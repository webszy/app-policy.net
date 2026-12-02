import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { hash, Issue } from '../../model.ts'
import type { Network } from '../../network.ts'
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
        queue.push({ storefront: country, chart: kind, category: genre, device: 'iphone' })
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
  id: appleId,
  name: z.string(),
  artistName: z.string().optional(),
  url: z.string(),
  kind: z.literal('apps'),
  artworkUrl100: z.string().optional(),
  releaseDate: z.string().optional(),
  genres: z.array(z.object({ genreId: appleId, name: z.string() })).optional()
})
export function feedUrl(c: Chart, limit: number) {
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
    const expected = c.chart === 'top-free' ? /free|免费/i : /paid|付费/i
    if (feed.country !== c.storefront || feed.id !== request || !expected.test(feed.title))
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
        icon_url: r.artworkUrl100,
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
      source_url: request,
      collected_at: now
    })
  }))
}
const lookupRow = z.object({
  wrapperType: z.literal('software'),
  kind: z.literal('software'),
  trackId: appNumber,
  trackName: z.string(),
  trackViewUrl: z.string(),
  bundleId: z.string().optional(),
  artistId: appNumber.optional(),
  artistName: z.string().optional(),
  sellerName: z.string().optional(),
  artistViewUrl: z.string().optional(),
  sellerUrl: z.string().optional(),
  description: z.string().optional(),
  artworkUrl512: z.string().optional(),
  artworkUrl100: z.string().optional(),
  primaryGenreId: appNumber.optional(),
  primaryGenreName: z.string().optional(),
  genreIds: z.array(appNumber).optional(),
  genres: z.array(z.string()).optional(),
  languageCodesISO2A: z.array(z.string()).optional(),
  price: z.number().optional(),
  formattedPrice: z.string().optional(),
  currency: z.string().optional(),
  version: z.string().optional(),
  releaseDate: z.string().optional(),
  currentVersionReleaseDate: z.string().optional(),
  averageUserRating: z.number().optional(),
  userRatingCount: z.number().optional(),
  minimumOsVersion: z.string().optional(),
  trackContentRating: z.string().optional()
})
export function parseLookup(
  raw: unknown,
  appId: string,
  country: Metadata['storefront'],
  source: string
): Metadata {
  const response = z.object({ resultCount: z.int(), results: z.array(lookupRow) }).parse(raw)
  if (response.resultCount !== 1 || response.results.length !== 1 || response.results[0].trackId !== appId)
    throw new Issue('lookup_missing_or_mismatched')
  const a = response.results[0]
  return metadataSchema.parse({
    platform: 'ios',
    storefront: country,
    app_id: appId,
    bundle_id: a.bundleId,
    app_name: a.trackName,
    description: a.description,
    icon_url: a.artworkUrl512 ?? a.artworkUrl100,
    developer_id: a.artistId,
    developer_name: a.artistName,
    seller_name: a.sellerName,
    developer_store_url: a.artistViewUrl,
    developer_website_url: a.sellerUrl,
    primary_category_id: a.primaryGenreId,
    primary_category: a.primaryGenreName,
    category_ids: a.genreIds,
    categories: a.genres,
    app_store_url: a.trackViewUrl,
    supported_languages: a.languageCodesISO2A,
    price: a.price,
    currency: a.currency,
    formatted_price: a.formattedPrice,
    is_free: a.price === undefined ? null : a.price === 0,
    version: a.version,
    release_date: a.releaseDate,
    current_version_release_date: a.currentVersionReleaseDate,
    rating: a.averageUserRating,
    rating_count: a.userRatingCount,
    minimum_os_version: a.minimumOsVersion,
    content_rating: a.trackContentRating,
    source_url: source,
    collected_at: new Date().toISOString(),
    metadata_status: 'success'
  })
}
export class AppleCharts implements ChartAdapter {
  private network: Network
  private approvals: Settings['source_approvals']
  constructor(network: Network, approvals: Settings['source_approvals']) {
    this.network = network
    this.approvals = approvals
  }
  private async json(url: string) {
    return JSON.parse((await this.network.read(url, (u) => u === url)).bytes.toString('utf8'))
  }
  async capture(c: Chart, limit: number) {
    if (c.category === 'kids') throw new Issue('kids_chart_requires_licensed_import')
    const source = c.category === 'all-apps' ? 'apple-rss' : 'apple-legacy-rss'
    const permit = this.approvals.find((a) => a.source === source)
    if (!permit) throw new Issue('chart_source_permission_unverified')
    if (!permit.device_evidence) throw new Issue('iphone_scope_unverified')
    const url = feedUrl(c, limit)
    return freezeSnapshot({
      ...c,
      source,
      source_url: url,
      device_evidence: permit.device_evidence,
      rights_evidence: permit.evidence,
      captured_at: new Date().toISOString(),
      limit,
      entries: parseFeed(await this.json(url), c, url, limit)
    })
  }
  async metadata(appId: string, country: Metadata['storefront']) {
    if (!this.approvals.some((a) => a.source === 'apple-lookup'))
      throw new Issue('metadata_permission_unverified')
    const url = `https://itunes.apple.com/lookup?id=${appleId.parse(appId)}&country=${storefront.parse(country)}`
    return parseLookup(await this.json(url), appId, country, url)
  }
}
