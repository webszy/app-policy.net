// Diagnostics only. No app payload or chart ranks leave memory; all endpoints and sizes are fixed.
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { Network, safeTransport } from '../network.ts'
import { configuration, feedUrl, lookupUrl, parseFeed, parseLookup, parseSearch, searchUrl } from '../sources/apple/charts.ts'
import { sourceDecision, type AppleSource } from '../sources/policy.ts'
import { Issue } from '../model.ts'
import { report } from '../store.ts'
const { values } = parseArgs({ options: { dns: { type: 'string' }, output: { type: 'string' } } })
const net = new Network(
  safeTransport(z.enum(['system', 'public-doh']).parse(values.dns ?? 'system') === 'public-doh'),
  3200
)
const results: Record<string, unknown>[] = []
const { options } = await configuration(fileURLToPath(new URL('../../config', import.meta.url)))
async function probe(source: AppleSource, url: string, inspect: (json: unknown) => Record<string, unknown>) {
  const at = new Date().toISOString()
  const { reason } = sourceDecision(options, source)
  if (reason) {
    results.push({ url, at, source, requested: false, outcome: reason })
    return
  }
  try {
    const p = await net.read(url, (u) => u === url)
    const raw = JSON.parse(p.bytes.toString('utf8'))
    results.push({ url, at, source, http_status: p.status, ...inspect(raw) })
  } catch (e) {
    results.push({ url, at, source, outcome: e instanceof Issue ? e.code : 'invalid_source_response' })
  }
}
for (const country of ['us', 'cn'] as const) {
  for (const chart of ['top-free', 'top-paid'] as const) {
    for (const category of ['all-apps', '6002']) {
      const task = { storefront: country, device: 'iphone' as const, chart, category },
        limit = category === 'all-apps' ? 10 : 2,
        u = feedUrl(task, limit)
      await probe(category === 'all-apps' ? 'apple-rss' : 'apple-legacy-rss', u, (raw) => {
        const entries = parseFeed(raw, task, u, limit)
        const rows = z.object({ feed: z.object({ results: z.array(z.record(z.string(), z.unknown())).optional() }).passthrough() }).parse(raw).feed
        return {
          parsed: true,
          count: entries.length,
          storefront: country,
          chart,
          category,
          first_rank: entries[0]?.rank,
          last_rank: entries.at(-1)?.rank,
          device_field_present: [rows, ...(rows.results ?? [])].some(r => Object.keys(r).some(k => /device/i.test(k))),
          fields: Object.keys(rows.results?.[0] ?? {}).sort()
        }
      })
    }
  }
  const id = '6444915884',
    u = lookupUrl(id, country)
  await probe('apple-lookup', u, (raw) => {
    const m = parseLookup(raw, id, country, u)
    return {
      parsed: true,
      storefront: country,
      matched_app_id: true,
      matched_storefront: true,
      supported_devices_present: Array.isArray(m.supported_devices),
      seller_website_present: !!m.seller_website_url,
      currency: m.currency,
      fields: Object.keys(
        z.object({ results: z.array(z.record(z.string(), z.unknown())) }).parse(raw).results[0]
      ).sort(),
      missing_metadata_fields: Object.entries(m)
        .filter(([, v]) => v === null)
        .map(([k]) => k)
    }
  })
}
const search = searchUrl('Apple', 'us', 1, 'developer')
await probe('apple-search', search.href, raw => {
  const found = parseSearch(raw, 'us', search)
  return { parsed: true, count: found.length, ranked: false }
})
const diagnostics = { purpose: 'interface verification only', results }
if (values.output) await report(resolve(process.env.INIT_CWD ?? process.cwd(), values.output), diagnostics)
console.log(JSON.stringify(diagnostics, null, 2))
