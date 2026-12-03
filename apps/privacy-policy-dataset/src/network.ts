import { AsyncLocalStorage } from 'node:async_hooks'
import http from 'node:http'
import https from 'node:https'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import robotsParser from 'robots-parser'
import { canonical, Issue, publicAddress } from './model.ts'

const agent = 'PrivacyPolicyDataset'
const maxSize = 2 * 1024 * 1024
export type Reply = { status: number; headers: http.IncomingHttpHeaders; bytes: Buffer }
type Address = { address: string; family: number }
const language = new AsyncLocalStorage<string>()
export const browserLocale = () => language.getStore()?.split(',')[0]
export const withStorefront = <T>(country: 'cn' | 'us', work: () => Promise<T>) =>
  language.run(country === 'cn' ? 'zh-CN,zh;q=0.9' : 'en-US,en;q=0.9', work)
type Transport = (url: URL, limit: number) => Promise<Reply>

function pinnedGet(url: URL, ip: Address, limit: number, accept = '*/*'): Promise<Reply> {
  const transport = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = transport.get(
      url,
      {
        agent: false,
        family: ip.family,
        signal: AbortSignal.timeout(15_000),
        lookup: (_host, _opts, cb) => queueMicrotask(() => cb(null, ip.address, ip.family)),
        headers: {
          'User-Agent': `${agent}/1.0 (internal research)`,
          Accept: accept,
          ...(language.getStore() ? { 'Accept-Language': language.getStore() } : {}),
          'Accept-Encoding': 'identity'
        }
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status < 200 || status >= 300) {
          resolve({ status, headers: res.headers, bytes: Buffer.alloc(0) })
          res.destroy()
          return
        }
        let length = 0
        const chunks: Buffer[] = []
        res.on('error', reject)
        if (Number(res.headers['content-length']) > limit) {
          res.destroy(new Issue('too_large', 'unsupported'))
          return
        }
        res.on('data', (chunk: Buffer) => {
          length += chunk.length
          if (length > limit) res.destroy(new Issue('too_large', 'unsupported'))
          else chunks.push(chunk)
        })
        res.on('end', () => resolve({ status, headers: res.headers, bytes: Buffer.concat(chunks) }))
      }
    )
    req.on('error', reject)
  })
}

// For environments with synthetic system DNS, use an explicit, fixed public DoH
// resolver. Both modes validate the complete answer and pin the actual connection.
async function addresses(host: string, doh: boolean): Promise<Address[]> {
  if (isIP(host)) return [{ address: host, family: isIP(host) }]
  if (!doh) {
    const cancel = new AbortController()
    const timeout = sleep(5000, undefined, { signal: cancel.signal }).then(() => {
      throw new Issue('dns_unavailable', 'failed')
    })
    try {
      return await Promise.race([lookup(host, { all: true }), timeout])
    } finally {
      cancel.abort()
    }
  }
  const results = await Promise.all(
    ['A', 'AAAA'].map(async (type) => {
      const url = new URL('https://dns.google/resolve')
      url.search = new URLSearchParams({ name: host, type }).toString()
      const r = await pinnedGet(url, { address: '8.8.8.8', family: 4 }, 32_768, 'application/dns-json')
      if (r.status !== 200) throw new Issue('dns_unavailable', 'failed')
      const answer = JSON.parse(r.bytes.toString()) as {
        Status: number
        Answer?: { type: number; data: string }[]
      }
      if (answer.Status !== 0) throw new Issue('dns_unavailable', 'failed')
      return (answer.Answer ?? [])
        .filter((a) => [1, 28].includes(a.type))
        .map((a) => ({ address: a.data, family: isIP(a.data) }))
    })
  )
  return results.flat()
}

export function safeTransport(doh = false): Transport {
  return async (url, limit) => {
    const host = url.hostname.replace(/^\[|\]$/g, '')
    const ips = await addresses(host, doh)
    if (!ips.length) throw new Issue('dns_unavailable', 'failed')
    if (ips.some((ip) => !publicAddress(ip.address))) throw new Issue('non_public_address')
    return pinnedGet(url, ips.find((ip) => ip.family === 4) ?? ips[0], limit)
  }
}

export class Network {
  private send: Transport
  private delay: number
  private next = new Map<string, number>()
  private pauses = new Map<string, number>()
  private rules = new Map<string, Promise<ReturnType<typeof robotsParser>>>()
  private checkpoint?: (deadlines: Record<string, number>) => Promise<void>
  private allowFetch?: (url: string) => boolean
  constructor(
    send = safeTransport(),
    delay = 1100,
    options?: {
      deadlines?: Record<string, number>
      save?: (deadlines: Record<string, number>) => Promise<void>
      allowFetch?: (url: string) => boolean
    }
  ) {
    this.send = send
    this.delay = delay
    if (options?.deadlines) this.next = new Map(Object.entries(options.deadlines))
    this.checkpoint = options?.save
    this.allowFetch = options?.allowFetch
  }
  private async saveDeadlines() {
    if (!this.checkpoint) return
    const deadlines: Record<string, number> = Object.create(null)
    for (const [host, next] of this.next) {
      const end = Math.max(next, this.pauses.get(host) ?? 0)
      if (end > Date.now()) deadlines[host] = end
    }
    await this.checkpoint(deadlines)
  }

  private async request(url: URL, limit: number, interval: number) {
    if (this.allowFetch?.(url.href) === false) throw new Issue('source_permission_denied')
    const host = url.hostname
    for (let attempt = 0; attempt < 3; attempt++) {
      const start = Math.max(Date.now(), this.next.get(host) ?? 0, this.pauses.get(host) ?? 0)
      if (start - Date.now() > 60_000) throw new Issue('server_backoff', 'failed')
      // Lookup and Search share Apple's host quota, including robots, concurrent reads and retries.
      const pace = host === 'itunes.apple.com' && this.delay > 0 ? Math.max(3200, this.delay) : this.delay
      this.next.set(host, start + Math.max(interval, pace))
      await this.saveDeadlines()
      if (start > Date.now()) await sleep(start - Date.now())
      if ((this.pauses.get(host) ?? 0) > Date.now()) throw new Issue('server_backoff', 'failed')
      try {
        const r = await this.send(url, limit)
        if (r.bytes.length > limit) throw new Issue('too_large', 'unsupported')
        if (![408, 429, 500, 502, 503, 504].includes(r.status)) return r
        const hint = r.headers['retry-after']
        const pause =
          hint && /^\d+$/.test(hint) ? Number(hint) * 1000 : hint ? Date.parse(hint) - Date.now() : 0
        this.pauses.set(
          host,
          Date.now() + Math.max(Number.isFinite(pause) ? pause : 0, this.delay * 2 ** attempt)
        )
        await this.saveDeadlines()
        if (attempt === 2) throw new Issue(`http_${r.status}`, 'failed')
      } catch (err) {
        if (err instanceof Issue) throw err
        if (attempt === 2) throw new Issue('network_error', 'failed')
        await sleep(this.delay * 2 ** attempt)
      }
    }
    throw new Issue('network_error', 'failed')
  }

  private async robots(origin: string) {
    const location = new URL('/robots.txt', origin)
    let url = location
    for (let hops = 0; hops <= 5; hops++) {
      const r = await this.request(url, 512_000, this.delay)
      if (r.status === 404 || r.status === 410) return robotsParser(location.href, '')
      if (r.status === 200) {
        if (
          (r.headers['content-encoding'] && r.headers['content-encoding'] !== 'identity') ||
          /^\s*</.test(r.bytes.toString())
        )
          throw new Issue('robots_unreadable')
        return robotsParser(location.href, r.bytes.toString('utf8'))
      }
      if (![301, 302, 303, 307, 308].includes(r.status) || !r.headers.location)
        throw new Issue('robots_unavailable', r.status >= 500 ? 'failed' : 'needs_review')
      url = new URL(canonical(new URL(r.headers.location, url).href))
      if (url.origin !== origin) throw new Issue('robots_external_redirect')
    }
    throw new Issue('robots_redirect_limit')
  }

  async read(input: string, allowed: (url: string) => boolean) {
    let url = new URL(canonical(input))
    for (let hop = 0; hop <= 5; hop++) {
      if (this.allowFetch?.(url.href) === false) throw new Issue('source_permission_denied')
      if (!allowed(url.href)) throw new Issue('access_not_reviewed')
      if (!this.rules.has(url.origin)) {
        const origin = url.origin
        this.rules.set(origin, this.robots(origin).catch(error => {
          this.rules.delete(origin)
          throw error
        }))
      }
      const robot = await this.rules.get(url.origin)!
      if (robot.isAllowed(url.href, agent) === false) throw new Issue('robots_disallowed')
      const r = await this.request(url, maxSize, (robot.getCrawlDelay(agent) ?? 0) * 1000)
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) {
        const next = new URL(canonical(new URL(r.headers.location, url).href))
        if (url.protocol === 'https:' && next.protocol !== 'https:') throw new Issue('insecure_redirect')
        url = next
        continue
      }
      if (r.status !== 200) throw new Issue(`http_${r.status}`, r.status >= 500 ? 'failed' : 'needs_review')
      if (r.headers['content-encoding'] && r.headers['content-encoding'] !== 'identity')
        throw new Issue('unsupported_encoding', 'unsupported')
      if (/\b(?:noarchive|noindex|none)\b/i.test(String(r.headers['x-robots-tag'])))
        throw new Issue('archiving_restricted')
      return { ...r, url: url.href }
    }
    throw new Issue('redirect_limit')
  }
}
export type Page = Awaited<ReturnType<Network['read']>>
