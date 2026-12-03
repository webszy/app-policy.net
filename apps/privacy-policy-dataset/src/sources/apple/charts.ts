import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { checkText, hash, Issue } from '../../model.ts'
import { withStorefront, type Network } from '../../network.ts'
import { chartSource, retainMetadata, sourceDecision, type AppleSource, type PolicyConfig } from '../policy.ts'
import {
  appleId,
  chartType,
  metadataSchema,
  settings,
  snapshot,
  storefront,
  type Chart,
  type Metadata,
  type Settings,
  type Snapshot
} from '../../validators/legal.ts'

export async function configuration(dir: string) {
  const [countries, charts, genres, options] = await Promise.all(
    ['storefronts', 'charts', 'categories', 'collector'].map(async (file) =>
      JSON.parse(await readFile(join(dir, file + '.json'), 'utf8'))
    )
  )
  const categories = z.record(z.string().regex(/^(?:\d{4}|kids)$/), z.string()).parse(genres)
  const queue: Chart[] = []
  for (const country of z.array(storefront).parse(countries))
    for (const kind of z.array(chartType).parse(charts))
      for (const genre of ['all-apps', ...Object.keys(categories)])
        queue.push({ storefront: country, chart: kind, category: genre, device: 'iphone', requested_device: 'iphone' })
  return { queue, categories, options: settings.parse(options) }
}
export type SnapshotInput = Omit<Snapshot, 'id'>
export function freezeSnapshot(input: SnapshotInput) {
  const normalized = snapshot.parse({ ...input, id: '0'.repeat(64) })
  const { id: _id, ...fields } = normalized
  void _id
  return { ...fields, id: hash(JSON.stringify(fields)) }
}
export interface ChartAdapter {
  capture(chart: Chart, limit: number): Promise<Snapshot>
  metadata(appId: string, region: Metadata['storefront']): Promise<Metadata>
}
const appNumber = z.union([appleId, z.int().positive().transform(String)])
const feedRow = z.object({
  id: appNumber,
  name: z.string(),
  artistName: z.string().optional(),
  url: z.string(),
  kind: z.literal('apps'),
  releaseDate: z.string().optional(),
  genres: z.array(z.object({ genreId: appleId, name: z.string() })).optional()
})
export function feedUrl(c: Chart, limit: number) {
  z.int().min(1).max(100).parse(limit)
  if (c.category === 'kids') throw new Issue('kids_chart_requires_licensed_import')
  if (c.category === 'all-apps')
    return `https://rss.marketingtools.apple.com/api/v2/${c.storefront}/apps/${c.chart}/${[10, 25, 50, 100].find((n) => n >= limit)}/apps.json`
  const list = c.chart === 'top-free' ? 'topfreeapplications' : 'toppaidapplications'
  return `https://itunes.apple.com/${c.storefront}/rss/${list}/limit=${limit}/genre=${c.category}/json`
}
export function parseFeed(raw: unknown, c: Chart, request: string, limit: number) {
  const now = new Date().toISOString()
  if (request !== feedUrl(c, limit)) throw new Issue('wrong_chart_endpoint')
  if (c.category === 'all-apps') {
    const { feed } = z
      .object({
        feed: z.object({ id: z.string(), country: storefront, title: z.string(), results: z.array(feedRow) })
      })
      .parse(raw)
    const free = /\bfree\b|免费|免費/i.test(feed.title), paid = /\bpaid\b|付费|付費/i.test(feed.title)
    if (feed.country !== c.storefront || feed.id !== request || free === paid || free !== (c.chart === 'top-free'))
      throw new Issue('wrong_chart_identity')
    return feed.results.slice(0, limit).map((r, i) => ({
      rank: i + 1,
      app_id: r.id,
      metadata: metadataSchema.parse({
        platform: 'ios',
        app_id: r.id,
        storefront: c.storefront,
        app_name: r.name,
        developer_name: r.artistName,
        app_store_url: r.url,
        source_type: 'apple-rss',
        supported_devices: null,
        seller_website_url: null,
        release_date: r.releaseDate,
        category_ids: r.genres?.map((g) => g.genreId),
        categories: r.genres?.map((g) => g.name),
        source_url: request,
        collected_at: now
      })
    }))
  }
  const legacy = z
    .object({
      feed: z.object({
        id: z.object({ label: z.string() }),
        entry: z.array(
          z.object({
            id: z.object({ attributes: z.object({ 'im:id': appleId }), label: z.string() }),
            'im:name': z.object({ label: z.string() }),
            category: z.object({ attributes: z.object({ 'im:id': appleId, label: z.string() }) }).optional()
          })
        )
      })
    })
    .parse(raw).feed
  // The returned feed identity must carry this storefront, chart and genre. Never derive a chart from all apps.
  const id = new URL(legacy.id.label),
    expected = new URL(request)
  if (
    id.hostname !== expected.hostname ||
    id.pathname.replace(/\/json\/?$/, '') !== expected.pathname.replace(/\/json\/?$/, '')
  )
    throw new Issue('wrong_chart_identity')
  return legacy.entry.slice(0, limit).map((r, i) => ({
    rank: i + 1,
    app_id: r.id.attributes['im:id'],
    metadata: metadataSchema.parse({
      platform: 'ios',
      app_id: r.id.attributes['im:id'],
      storefront: c.storefront,
      app_name: r['im:name'].label,
      app_store_url: r.id.label,
      primary_category_id: r.category?.attributes['im:id'],
      primary_category: r.category?.attributes.label,
      source_type: 'apple-legacy-rss',
      source_url: request,
      collected_at: now
    })
  }))
}
const lookupRow = z.object({
  wrapperType: z.literal('software'),
  kind: z.literal('software'),
  trackId: appNumber,
  trackName: z.string().nullish(),
  trackViewUrl: z.string().nullish(),
  bundleId: z.string().nullish(),
  artistId: appNumber.nullish(),
  artistName: z.string().nullish(),
  sellerName: z.string().nullish(),
  artistViewUrl: z.string().nullish(),
  sellerUrl: z.string().nullish(),
  description: z.string().nullish(),
  artworkUrl512: z.string().nullish(),
  artworkUrl100: z.string().nullish(),
  primaryGenreId: appNumber.nullish(),
  primaryGenreName: z.string().nullish(),
  genreIds: z.array(appNumber).nullish(),
  genres: z.array(z.string()).nullish(),
  languageCodesISO2A: z.array(z.string()).nullish(),
  supportedDevices: z.array(z.string()).nullish(),
  price: z.number().nullish(),
  formattedPrice: z.string().nullish(),
  currency: z.string().nullish(),
  version: z.string().nullish(),
  releaseDate: z.string().nullish(),
  currentVersionReleaseDate: z.string().nullish(),
  averageUserRating: z.number().nullish(),
  userRatingCount: z.number().nullish(),
  minimumOsVersion: z.string().nullish(),
  trackContentRating: z.string().nullish()
})
function softwareMetadata(
  a: z.output<typeof lookupRow>,
  country: Metadata['storefront'],
  source: string,
  sourceType: 'apple-lookup' | 'apple-search'
): Metadata {
  if (!a.trackViewUrl) throw new Issue('software_storefront_unverified')
  const store = URL.parse(a.trackViewUrl)
  if (!store || !['apps.apple.com', 'itunes.apple.com'].includes(store.hostname) ||
    store.pathname.split('/')[1] !== country || store.pathname.match(/\/id(\d+)\/?$/)?.[1] !== a.trackId)
    throw new Issue('software_store_identity_mismatch')
  const metadata = metadataSchema.safeParse({
    platform: 'ios',
    storefront: country,
    app_id: a.trackId,
    bundle_id: a.bundleId,
    app_name: a.trackName,
    description: a.description,
    icon_url: a.artworkUrl512 ?? a.artworkUrl100,
    developer_id: a.artistId,
    developer_name: a.artistName,
    seller_name: a.sellerName,
    developer_store_url: a.artistViewUrl,
    seller_website_url: a.sellerUrl || null,
    primary_category_id: a.primaryGenreId,
    primary_category: a.primaryGenreName,
    category_ids: a.genreIds,
    categories: a.genres,
    app_store_url: a.trackViewUrl,
    supported_languages: a.languageCodesISO2A,
    supported_devices: a.supportedDevices ?? null,
    price: a.price,
    currency: a.currency,
    formatted_price: a.formattedPrice,
    is_free: a.price == null ? null : a.price === 0,
    version: a.version,
    release_date: a.releaseDate,
    current_version_release_date: a.currentVersionReleaseDate,
    rating: a.averageUserRating,
    rating_count: a.userRatingCount,
    minimum_os_version: a.minimumOsVersion,
    content_rating: a.trackContentRating,
    source_url: source,
    source_type: sourceType,
    collected_at: new Date().toISOString(),
    metadata_status: 'success'
  })
  if (!metadata.success) throw new Issue('invalid_software_metadata')
  return metadata.data
}
function softwareResults(raw: unknown) {
  const response = z.object({ resultCount: z.int().nonnegative(), results: z.array(lookupRow) }).safeParse(raw)
  if (!response.success || response.data.resultCount !== response.data.results.length)
    throw new Issue('invalid_software_response')
  return response.data.results
}
export function parseLookup(raw: unknown, appId: string, country: Metadata['storefront'], url: string) {
  const rows = softwareResults(raw)
  if (!rows.length) throw new Issue('lookup_empty_storefront_result')
  if (rows.length !== 1 || rows[0].trackId !== appId) throw new Issue('lookup_identity_mismatch')
  return softwareMetadata(rows[0], country, url, 'apple-lookup')
}
export function lookupUrl(id: string, country: Metadata['storefront']) {
  return `https://itunes.apple.com/lookup?id=${appleId.parse(id)}&country=${storefront.parse(country)}`
}
export function searchUrl(keyword: string, country: string, limit: number, by: 'app' | 'developer' = 'app') {
  const term = checkText(z.string().trim().min(1).max(200).parse(keyword))
  const u = new URL('https://itunes.apple.com/search')
  u.search = new URLSearchParams({ term, country: z.string().regex(/^[a-z]{2}$/).parse(country),
    media: 'software', entity: 'software', limit: String(z.int().min(1).max(200).parse(limit)) }).toString()
  if (by === 'developer') u.searchParams.set('attribute', 'softwareDeveloper')
  return u
}
export function parseSearch(raw: unknown, country: Metadata['storefront'], url: URL) {
  const seen = new Set<string>()
  return softwareResults(raw).flatMap(row => {
    const meta = softwareMetadata(row, country, url.href, 'apple-search')
    if (seen.has(meta.app_id)) return []
    seen.add(meta.app_id)
    return [{ source_type: 'apple-search' as const, source_url: url.href, query: url.searchParams.get('term')!,
      storefront: country, discovered_at: meta.collected_at!, chart_id: null, rank: null, metadata: meta }]
  })
}
type CatalogResponse = { expires: number; value: unknown }
export class AppleCharts implements ChartAdapter {
  private network: Network
  private config: PolicyConfig
  private cache = new Map<string, CatalogResponse>()
  private pending = new Map<string, Promise<CatalogResponse>>()
  constructor(network: Network, config: PolicyConfig | Settings['source_approvals']) {
    this.network = network
    this.config = Array.isArray(config) ? { source_approvals: config } : config
  }
  private async read<T>(id: AppleSource, url: string, country: Metadata['storefront'], parse: (raw: unknown) => T) {
    const decision = sourceDecision(this.config, id, id === 'apple-lookup' ? 'api_access' : 'app_discovery')
    if (decision.reason) throw new Issue(decision.reason)
    const cached = this.cache.get(url)
    if (cached && cached.expires > Date.now()) return parse(cached.value)
    let pending = this.pending.get(url)
    if (!pending) {
      pending = withStorefront(country, async () => {
        const page = await this.network.read(url, target => target === url)
        const control = String(page.headers['cache-control'] ?? '')
        const maxAge = /no-store|no-cache/i.test(control) ? 0 : Number(control.match(/\bmax-age=(\d+)/i)?.[1] ?? 300)
        try {
          return { expires: Date.now() + Math.min(300, maxAge) * 1000, value: JSON.parse(page.bytes.toString('utf8')) }
        } catch { throw new Issue('invalid_apple_json') }
      }).finally(() => this.pending.delete(url))
      this.pending.set(url, pending)
    }
    const response = await pending
    const result = parse(response.value)
    if ((id === 'apple-lookup' || id === 'apple-search') && response.expires > Date.now()) {
      if (this.cache.size >= 64) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(url, response)
    }
    return result
  }
  async discoverChart(c: Chart, limit: number) {
    const source = chartSource(c)
    if (!source) throw new Issue('kids_chart_requires_licensed_import')
    const url = feedUrl(c, limit)
    return this.read(source, url, c.storefront, raw => parseFeed(raw, c, url, limit))
  }
  async capture(c: Chart, limit: number) {
    const source = chartSource(c)
    if (!source) throw new Issue('kids_chart_requires_licensed_import')
    const { reason, permit, retentionReason } = sourceDecision(this.config, source)
    if (reason) throw new Issue(reason)
    if (!permit) throw new Issue(retentionReason!)
    const entries = await this.discoverChart(c, limit)
    if (!entries.length) throw new Issue('chart_empty_feed')
    const evidence = source === 'apple-legacy-rss'
      ? this.config.source_approvals.find(a => a.source === source)?.device_evidence : null
    return freezeSnapshot({
      ...c,
      requested_device: c.device,
      source,
      source_url: feedUrl(c, limit),
      source_device_scope: evidence ? 'iphone' : 'unspecified',
      device_evidence: evidence ?? null,
      rights_evidence: permit.evidence,
      metadata_retention_status: permit.status,
      captured_at: new Date().toISOString(),
      limit,
      entries: entries.map(e => ({ ...e, metadata: retainMetadata(e.metadata, permit) }))
    })
  }
  async metadata(appId: string, country: Metadata['storefront']) {
    const url = lookupUrl(appId, country)
    try {
      return await this.read('apple-lookup', url, country, raw => parseLookup(raw, appId, country, url))
    } catch (e) {
      if (e instanceof Issue && e.code === 'http_410') throw new Issue('lookup_gone_in_storefront')
      if (e instanceof Issue && e.code === 'http_451') throw new Issue('lookup_region_restricted')
      throw e
    }
  }
  async search(keyword: string, country: Metadata['storefront'], limit: number, by: 'app' | 'developer' = 'app') {
    const url = searchUrl(keyword, storefront.parse(country), limit, by)
    return this.read('apple-search', url.href, country, raw => parseSearch(raw, country, url).slice(0, limit))
  }
}
