import { join } from 'node:path'
import { z } from 'zod'
import { pageAnchors } from '../discovery/links.ts'
import { applyMetadata, importApp, issueStatus, lookupPermit, seed, type RunOptions } from '../discovery/process.ts'
import { readDiscoveryPage } from '../fetcher/legal.ts'
import { coversSite } from './policy.ts'
import { canonical, hash, Issue } from '../model.ts'
import { withStorefront } from '../network.ts'
import type { Dataset } from '../storage/legal.ts'
import { optional, report } from '../store.ts'
import { appleId, metadataSchema, storefront, url, type AppRecord } from '../validators/legal.ts'
import { parseAppInput } from './import.ts'

const locator = z.strictObject({
  app_id: appleId.optional(),
  storefront: storefront.optional(),
  app_store_url: url.optional(),
  developer_website_url: url.optional(),
  rights_evidence: url.optional()
}).refine(x => x.app_id || x.app_store_url || x.developer_website_url)
type Locator = z.infer<typeof locator>
const identity = z.object({ app_id: appleId, storefront })
const receipt = z.object({
  input: locator,
  basis: z.string(),
  regions: z.array(identity),
  status: z.enum(['queued', 'blocked', 'needs_review', 'failed']),
  reason: z.string().regex(/^[a-z0-9_]+$/).nullable()
})
type Receipt = z.infer<typeof receipt>
const ledgerPath = (db: Dataset) => join(db.root, 'state', 'source-requests.json')
export async function sourceRequests(db: Dataset) {
  return z.array(receipt).parse(JSON.parse(await optional(ledgerPath(db)) ?? '[]'))
}
export function storeIdentity(raw: string) {
  const u = new URL(canonical(raw))
  if (u.protocol !== 'https:' || !['apps.apple.com', 'itunes.apple.com'].includes(u.hostname)) return null
  const m = /^\/(us|cn)\/app\/(?:[^/]+\/)?id([1-9]\d{0,18})\/?$/.exec(u.pathname)
  return m ? identity.parse({ storefront: m[1], app_id: m[2] }) : null
}
function parseLocator(raw: unknown): Locator {
  if (typeof raw === 'number') raw = String(z.int().positive().parse(raw))
  if (typeof raw === 'string') {
    if (appleId.safeParse(raw).success) raw = { app_id: raw }
    else {
      const hostname = new URL(canonical(raw)).hostname
      raw = ['apps.apple.com', 'itunes.apple.com'].includes(hostname)
        ? { app_store_url: raw } : { developer_website_url: raw }
    }
  }
  const input = locator.parse(raw)
  if (input.app_store_url) {
    const id = storeIdentity(input.app_store_url)
    if (!id || (input.app_id && input.app_id !== id.app_id) ||
        (input.storefront && input.storefront !== id.storefront)) throw new Issue('invalid_store_identity')
    Object.assign(input, id)
  }
  if (input.developer_website_url && ['apps.apple.com', 'itunes.apple.com'].includes(new URL(input.developer_website_url).hostname))
    throw new Issue('expected_developer_website')
  return input
}
export function independentInput(raw: unknown) {
  if (raw && typeof raw === 'object') {
    const { rank, chart_id, ...row } = raw as Record<string, unknown>
    if (rank != null || chart_id != null) throw new Issue('rank_requires_chart_import')
    if ('metadata' in row || 'app_name' in row || 'source_url' in row) return parseAppInput(row)
    if (row.platform !== undefined && row.platform !== 'ios') throw new Issue('unsupported_platform')
    delete row.platform
    if (typeof row.app_id === 'number') row.app_id = String(z.int().positive().parse(row.app_id))
    return parseLocator(row)
  }
  return parseLocator(raw)
}
export const permittedMetadata = (a: AppRecord) =>
  !!(a.metadata_status === 'success' && a.source_url && (a.metadata_rights.length || a.metadata_uses?.length) && a.metadata_evidence.length)
async function markIndependent(db: Dataset, app: AppRecord) {
  if (app.collection_source !== 'independent') await db.saveApp({ ...app, collection_source: 'independent' })
  return identity.parse(app)
}
function matches(app: AppRecord, s: Locator) {
  return permittedMetadata(app) && (!s.app_id || app.app_id === s.app_id) &&
    (!s.storefront || app.storefront === s.storefront) &&
    (!s.developer_website_url || app.developer_website_url === s.developer_website_url || app.seller_website_url === s.developer_website_url)
}
async function resolveSource(db: Dataset, input: Locator, o: RunOptions, row: Receipt) {
  const website = input.developer_website_url
  const site = website && o.sites.find(s => s.allow_discovery && coversSite(s, website))
  const found: { app_id: string; storefront: 'us' | 'cn'; name?: string; store?: string }[] = []
  if (input.developer_website_url) {
    const read = () => readDiscoveryPage(input.developer_website_url!, o)
    const page = await (input.storefront ? withStorefront(input.storefront, read) : read())
    for (const a of pageAnchors(page)) {
      let store: string
      try { store = canonical(new URL(a.href, page.url).href) } catch { continue }
      const id = storeIdentity(store)
      if (!id || (input.storefront && input.storefront !== id.storefront) || (input.app_id && input.app_id !== id.app_id)) continue
      if (!found.some(f => f.app_id === id.app_id && f.storefront === id.storefront)) {
        const name = a.label.trim()
        found.push({ ...id, store, name: /^(?:download|get|view|open|install|app store|下载|获取|查看)/i.test(name) ? undefined : name || undefined })
      }
    }
    if (!found.length) throw new Issue('no_attributed_store_link')
    if (new Set(found.map(x => x.app_id)).size > 1) throw new Issue('ambiguous_developer_app')
  } else if (input.app_id) {
    for (const country of input.storefront ? [input.storefront] : storefront.options)
      found.push({ app_id: input.app_id, storefront: country })
  }
  let problem: unknown
  for (const id of found) {
    try {
      const existing = db.apps.get(`ios:${id.app_id}:${id.storefront}`)
      if (existing && permittedMetadata(existing)) {
        row.regions.push(await markIndependent(db, existing))
        continue
      }
      const rights = (site && site.url === website && site.metadata_rights_evidence) || input.rights_evidence
      const fromSite = !!(website && id.name && rights)
      const permit = fromSite ? { status: 'allowed', scope: 'reviewed_metadata', evidence: rights! } as const : lookupPermit(o)
      if (!permit) throw new Issue('metadata_permission_unverified')
      const meta = fromSite ? metadataSchema.parse({
        platform: 'ios', ...identity.parse(id), app_name: id.name, app_store_url: id.store, source_url: website
      }) : await withStorefront(id.storefront, () => o.adapter.metadata(id.app_id, id.storefront))
      if (meta.app_id !== id.app_id || meta.storefront !== id.storefront || !meta.source_url || !meta.app_name)
        throw new Issue('metadata_identity_mismatch')
      const app = seed(db, metadataSchema.parse({ platform: 'ios', ...identity.parse(id) }))
      applyMetadata(app, meta, permit, fromSite ? 'import' : 'lookup')
      app.metadata_status = 'success'
      app.collection_source = 'independent'
      app.metadata_evidence = [...new Set([...app.metadata_evidence, input.app_store_url, website, id.store].filter((u): u is string => !!u))]
      await db.saveApp(app)
      row.regions.push(identity.parse(app))
    } catch (e) {
      if (!(e instanceof Issue || e instanceof z.ZodError)) throw e
      problem = e
    }
  }
  if (problem) throw problem
}
// Caller holds the dataset writer lock. Retain unresolved identifiers separately from real App regions.
export async function enqueueSources(db: Dataset, raw: unknown[], o: RunOptions, retry = false) {
  const locators: Locator[] = []
  const apps = []
  for (const input of raw.map(independentInput)) {
    if ('metadata' in input) apps.push(input)
    else locators.push(input)
  }
  for (const app of apps) await importApp(db, app)
  const previous = await sourceRequests(db)
  const key = (s: Locator) => JSON.stringify(locator.parse(s))
  const entries = new Map(previous.map(r => [key(r.input), r]))
  const requested = new Set(locators.map(key))
  // Metadata imported later in the same or a subsequent file can resolve blocked identifiers offline.
  for (const input of new Map([...previous.map(r => r.input), ...locators].map(s => [key(s), s])).values()) {
    const k = key(input), old = entries.get(k)
    const basis = hash(JSON.stringify([o.sourcePolicy ?? o.metadataRights ?? null,
      o.sites.filter(s => input.developer_website_url && coversSite(s, input.developer_website_url)),
      o.restricted?.filter(s => s.url === input.developer_website_url), o.grants.find(s => s.url === input.developer_website_url)]))
    const row: Receipt = { input, basis, regions: [], status: 'queued', reason: null }
    const local = [...db.apps.values()].filter(a => matches(a, input))
    if (local.length) {
      for (const app of local) row.regions.push(await markIndependent(db, app))
    } else {
      if (!requested.has(k) || (old?.basis === basis && (!retry || old.status === 'queued') &&
          old.regions.every(id => db.apps.has(`ios:${id.app_id}:${id.storefront}`)))) continue
      try { await resolveSource(db, input, o, row) } catch (e) {
        if (!(e instanceof Issue || e instanceof z.ZodError)) throw e
        const issue = issueStatus(e)
        row.status = issue.status === 'blocked' ? 'blocked' : issue.status === 'failed' ? 'failed' : 'needs_review'
        row.reason = issue.reason
      }
    }
    if (JSON.stringify(row) !== JSON.stringify(old)) {
      entries.set(k, row)
      await report(ledgerPath(db), [...entries.values()])
    }
  }
  await db.reindex()
  return { imported_metadata: apps.length, requests: [...entries].filter(([k]) => requested.has(k)).map(([, r]) => r) }
}
