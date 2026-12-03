import { load } from 'cheerio'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { canonical, Issue, type Permission, type SourceAccess } from '../model.ts'
import { readDiscoveryPage } from '../fetcher/legal.ts'
import { coversSite } from '../sources/policy.ts'
import { decode } from '../extract.ts'
import type { Network, Page } from '../network.ts'
import {
  discovery,
  standardEula,
  urlFields,
  type AppRecord,
  type Discovery,
  type DocType,
  type LinkField,
  type Metadata,
  type Settings
} from '../validators/legal.ts'
import { typesIn } from '../extractor/legal.ts'

export const legalField: Partial<Record<DocType, Exclude<LinkField, 'legal_url'>>> = {
  privacy_policy: 'privacy_policy_url',
  terms_of_service: 'terms_of_service_url',
  terms_of_use: 'terms_of_use_url',
  user_agreement: 'user_agreement_url',
  custom_eula: 'eula_url',
  apple_standard_eula: 'eula_url'
}
export const isDocument = (f: LinkField) => f !== 'legal_url' && Object.values(legalField).includes(f)
function classify(label: string, href: string): LinkField | null {
  if (href === standardEula) return 'eula_url'
  if (/privacy choices|隐私选择/i.test(label)) return 'privacy_choices_url'
  if (/^(?:terms|条款)\s*[:：]?$/i.test(label.trim())) return 'legal_url'
  const kind = typesIn(label)[0]
  if (kind) return legalField[kind] ?? null
  if (/^(?:legal(?: notice| information)?|法律(?:信息|声明)?)$/i.test(label.trim())) return 'legal_url'
  if (/^(?:technical support|support|技术支持|支持)$/i.test(label.trim())) return 'support_url'
  if (/^(?:developer website|开发者网站|开发者官网)$/i.test(label.trim())) return 'developer_website_url'
  if (/^(?:app website|official app website|应用官网)$/i.test(label.trim())) return 'app_website_url'
  return null
}
export function addLink(
  app: AppRecord,
  field: LinkField,
  raw: string,
  from: string,
  method: Discovery['discovery_method'],
  at = new Date().toISOString()
) {
  const link = discovery.parse({
    field,
    original_url: raw,
    discovered_from: from,
    discovery_method: method,
    discovered_at: at
  })
  const normalized = canonical(raw)
  if (
    !app.links.some(
      (l) =>
        l.field === field &&
        l.original_url === raw &&
        l.discovered_from === from &&
        l.discovery_method === method
    )
  )
    app.links.push(link)
  if (field !== 'legal_url' && (!app[field] || canonical(app[field]) === normalized)) app[field] = normalized
}
export function metadataLinks(app: AppRecord, method: 'lookup' | 'import', source: Metadata = app, description = source.description) {
  if (!source.source_url) return
  for (const field of [...urlFields, 'seller_website_url'] as const)
    if (source[field]) addLink(app, field, source[field], source.source_url, method)
  for (const line of (description ?? '').split(/\r?\n/)) {
    for (const m of line.matchAll(/https?:\/\/[^\s<>\])，。；]+/g)) {
      const raw = m[0].replace(/[.,;]+$/, '')
      try {
        const candidate = canonical(raw)
        const field =
          classify(
            line
              .slice(0, m.index)
              .split(/https?:\/\/\S+/)
              .at(-1) ?? '',
            candidate
          ) ?? classify(decodeURI(new URL(candidate).pathname).replace(/[-_/]/g, ' '), candidate)
        if (field) addLink(app, field, raw, source.source_url, 'description')
      } catch (e) {
        if (!(e instanceof Issue || e instanceof URIError)) throw e
      }
    }
  }
}
export function pageAnchors(page: Page) {
  const raw = decode(page)
  const anchors: { label: string; href: string; footer?: boolean }[] = []
  if (/html/i.test(page.headers['content-type'] ?? '') || /^\s*(?:<!doctype html|<html)/i.test(raw)) {
    const $ = load(raw)
    if (
      $('input[type=password],iframe[src*="captcha"],form[id*="challenge"]').length ||
      /captcha|just a moment|access denied|人机验证/i.test($('title,h1').first().text())
    )
      throw new Issue('access_restricted')
    $('a[href]').each((_, a) => {
      anchors.push({
        label: $(a).text().trim(),
        href: $(a).attr('href')!,
        footer: !!$(a).closest('footer,[role=contentinfo]').length
      })
    })
  } else {
    type Node = { type: string; children?: Node[]; url?: string; value?: string }
    const label = (n: Node): string => n.value ?? n.children?.map(label).join('') ?? ''
    function visit(n: Node) {
      if (n.type === 'link' && n.url) anchors.push({ label: label(n), href: n.url })
      n.children?.forEach(visit)
    }
    visit(fromMarkdown(raw))
  }
  return anchors
}
export function discoverLinks(
  app: AppRecord,
  page: Page,
  method: Discovery['discovery_method'],
  trustedExternal: Set<string>
) {
  const base = page.url
  for (const a of pageAnchors(page)) {
    try {
      const original = new URL(a.href, base).href,
        target = canonical(original),
        field = classify(a.label, target)
      if (!field) continue
      if (
        new URL(target).origin !== new URL(base).origin &&
        target !== standardEula &&
        !trustedExternal.has(target)
      ) {
        // An observed external legal link is a candidate until its publisher and coverage are reviewed.
        if (isDocument(field) || field === 'legal_url')
          addLink(app, 'legal_url', original, base, a.footer ? 'footer' : method)
        continue
      }
      addLink(app, field, original, base, a.footer ? 'footer' : method)
    } catch (e) {
      if (!(e instanceof Issue || e instanceof TypeError)) throw e
    }
  }
}
export type ExploreOptions = {
  maxDepth: number
  maxPages: number
  sites: Settings['website_permissions']
  grants?: Permission[]
  restricted?: SourceAccess[]
  network: Network
  trusted: Set<string>
}
export async function explore(
  app: AppRecord,
  o: ExploreOptions,
  onIssue: (field: LinkField, url: string, e: unknown) => void
) {
  const depths = new Map<string, number>()
  const visited = new Set<string>(),
    queue: { field: LinkField; url: string; depth: number }[] = []
  const order: LinkField[] = ['app_website_url', 'developer_website_url', 'seller_website_url', 'legal_url', 'support_url']
  function enqueue(depth: number) {
    for (const field of order)
      for (const link of app.links.filter((l) => l.field === field)) {
        const url = canonical(link.original_url)
        if (!queue.some((j) => j.url === url) && !visited.has(url)) queue.push({ field, url, depth })
      }
  }
  enqueue(0)
  // A publisher-owned, approved metadata file may itself link directly to the legal text.
  if (
    app.source_url &&
    o.sites.some((grant) => grant.allow_discovery && coversSite(grant, app.source_url!)) &&
    !queue.some((item) => item.url === app.source_url)
  )
    queue.push({ field: 'source_url', url: app.source_url, depth: 0 })
  while (queue.length && visited.size < o.maxPages) {
    const item = queue.shift()!
    if (item.depth > o.maxDepth) continue
    visited.add(item.url)
    try {
      const page = await readDiscoveryPage(item.url, o)
      const before = app.links.length
      discoverLinks(
        app,
        page,
        item.field === 'legal_url' ? 'legal' : item.field === 'support_url' ? 'support' : 'website',
        o.trusted
      )
      for (const l of app.links.slice(before)) {
        const target = canonical(l.original_url)
        depths.set(target, Math.min(depths.get(target) ?? Infinity, item.depth + 1))
      }
      for (const l of app.links.filter((l) => canonical(l.original_url) === item.url))
        l.resolved_url = page.url
      if (item.depth < o.maxDepth) enqueue(item.depth + 1)
    } catch (e) {
      onIssue(item.field, item.url, e)
    }
  }
  return { visited, depths }
}
