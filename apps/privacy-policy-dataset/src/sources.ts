import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import { canonical, Issue, metadata, type Metadata } from './model.ts'
import type { Network } from './network.ts'

export type Filters = {
  source?: string
  storefront?: string
  category?: string
  keyword?: string
  limit: number
}
export function matches(a: Metadata, f: Filters) {
  return (
    (!f.storefront || a.storefront?.toLowerCase() === f.storefront.toLowerCase()) &&
    (!f.category || [a.category, ...a.topics].some((s) => s?.toLowerCase() === f.category!.toLowerCase())) &&
    (!f.keyword ||
      [a.app_name, a.developer, a.category, a.bundle_id].some((s) =>
        s?.toLowerCase().includes(f.keyword!.toLowerCase())
      ))
  )
}
export async function imported(path: string): Promise<Metadata[]> {
  const data = await readFile(path, 'utf8')
  const rows: unknown[] = path.toLowerCase().endsWith('.csv')
    ? parse(data, { columns: true, bom: true, skip_empty_lines: true, trim: true })
    : data
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l, i) => {
          try {
            return JSON.parse(l)
          } catch {
            throw new Error(`Invalid JSON on input line ${i + 1}`)
          }
        })
  return rows.map((row, i) => {
    try {
      if (typeof row === 'string') return metadata.parse({ privacy_policy_url: row })
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Issue('invalid_input')
      return metadata.parse(
        Object.fromEntries(
          Object.entries(row).map(([k, v]) => [
            k,
            ['topics', 'metadata_sources'].includes(k) && typeof v === 'string'
              ? v
                  .split('|')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : v === ''
                ? null
                : v,
          ])
        )
      )
    } catch {
      throw new Error(`Invalid metadata on input record ${i + 1}`)
    }
  })
}
export const sourceApproval = z.strictObject({
  source: z.enum(['apple-search', 'apple-rss']),
  evidence: z.string().transform(canonical),
  reviewed_at: z.iso.date(),
  allow_internal_metadata: z.literal(true),
})
type Adapter = (f: Filters, network: Network) => Promise<Metadata[]>
const genres: Record<string, string> = {
  Utilities: '6002',
  Productivity: '6007',
  'Photo & Video': '6008',
  Games: '6014',
  'Health & Fitness': '6013',
  Finance: '6015',
  Education: '6017',
  'Social Networking': '6005',
  Lifestyle: '6012',
}
function country(value = 'us') {
  if (!/^[A-Za-z]{2}$/.test(value)) throw new Issue('invalid_storefront')
  return value.toLowerCase()
}
async function json(network: Network, url: URL) {
  const p = await network.read(url.href, (s) => s === url.href)
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(p.bytes))
}
const appleSearch: Adapter = async (f, network) => {
  if (!f.keyword) throw new Issue('keyword_required')
  if (f.category && !genres[f.category]) throw new Issue('unsupported_apple_category')
  const storefront = country(f.storefront)
  const url = new URL('https://itunes.apple.com/search')
  url.search = new URLSearchParams({
    term: f.keyword,
    country: storefront,
    media: 'software',
    entity: 'software',
    limit: String(Math.min(200, f.limit)),
  }).toString()
  const row = z.object({
    trackId: z.number(),
    trackName: z.string(),
    bundleId: z.string().optional(),
    artistName: z.string().optional(),
    primaryGenreName: z.string().optional(),
    trackViewUrl: z.string().optional(),
    sellerUrl: z.string().optional(),
    primaryGenreId: z.number().optional(),
  })
  const { results } = z.object({ results: z.array(row) }).parse(await json(network, url))
  return results
    .filter((a) => !f.category || String(a.primaryGenreId) === genres[f.category])
    .map((a) =>
      metadata.parse({
        app_id: a.trackId,
        app_name: a.trackName,
        bundle_id: a.bundleId,
        platform: 'ios',
        developer: a.artistName,
        category: a.primaryGenreName,
        storefront,
        app_store_url: a.trackViewUrl,
        developer_website: a.sellerUrl,
        source_url: url.href,
      })
    )
}
const appleRss: Adapter = async (f, network) => {
  if (f.category === 'AI Apps') throw new Issue('unsupported_apple_category')
  const storefront = country(f.storefront)
  const url = new URL(
    `https://rss.marketingtools.apple.com/api/v2/${storefront}/apps/top-free/${[10, 25, 50, 100].find((n) => n >= f.limit) ?? 100}/apps.json`
  )
  const row = z.object({
    id: z.string(),
    name: z.string(),
    artistName: z.string().optional(),
    url: z.string(),
    genres: z.array(z.object({ name: z.string(), genreId: z.string() })).optional(),
  })
  const { feed } = z.object({ feed: z.object({ results: z.array(row) }) }).parse(await json(network, url))
  return feed.results
    .map((a) =>
      metadata.parse({
        app_id: a.id,
        app_name: a.name,
        platform: 'ios',
        developer: a.artistName,
        category: a.genres?.find((g) => g.genreId !== '36')?.name,
        storefront,
        app_store_url: a.url,
        source_url: url.href,
      })
    )
    .filter((a) => matches(a, f))
}
export async function discover(
  f: Filters,
  network: Network,
  approved: z.output<typeof sourceApproval>[],
  catalog: string
) {
  if (!f.source || f.source === 'catalog')
    return (await imported(catalog)).filter((a) => matches(a, f)).slice(0, f.limit)
  const adapters: Record<string, Adapter> = { 'apple-search': appleSearch, 'apple-rss': appleRss }
  const adapter = Object.hasOwn(adapters, f.source) ? adapters[f.source] : null
  if (!adapter || !approved.some((g) => g.source === f.source))
    throw new Issue('discovery_source_not_approved')
  return (await adapter(f, network)).slice(0, f.limit)
}
