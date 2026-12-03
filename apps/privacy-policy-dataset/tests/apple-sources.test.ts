import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chartQueue, chooseChart, firstEntry, queueStatus } from '../src/agent/budget-queue.ts'
import { stageRegion } from '../src/agent/chart.ts'
import { newTask } from '../src/cli/queue.ts'
import { Network, type Reply } from '../src/network.ts'
import { AppleCharts, configuration, feedUrl, freezeSnapshot, lookupUrl, parseLookup } from '../src/sources/apple/charts.ts'
import { readImport } from '../src/sources/import.ts'
import { chartReview, sourceDecision } from '../src/sources/policy.ts'
import { Dataset } from '../src/storage/legal.ts'
import { metadataSchema, snapshotDevice, type Chart, type Settings } from '../src/validators/legal.ts'
import { readDiscoveryPage } from '../src/fetcher/legal.ts'

const { options, queue } = await configuration('config')
const us = queue[0]
const home = 'https://publisher.example.org'
const at = '2026-12-01T00:00:00.000Z'
const dirs: string[] = []
async function dataset() {
  const root = await mkdtemp(join(tmpdir(), 'apple-source-'))
  dirs.push(root)
  return new Dataset(root).open(false)
}
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))) })

const storeUrl = (country: string, id: string | number) => `https://apps.apple.com/${country}/app/fixture/id${id}`
function feed(c: Chart, endpoint: string, ids = [42, 11, 42]) {
  return { feed: { country: c.storefront, id: endpoint,
    title: c.chart === 'top-free' ? 'Top Free Apps' : '热门付费 App',
    results: ids.map(id => ({ id, name: `App ${id}`, artistName: 'Fixture Publisher', kind: 'apps',
      genres: [{ genreId: '6002', name: 'Utilities' }], url: storeUrl(c.storefront, id),
      artworkUrl100: home + '/unrequested.png' })) } }
}
function software(country: string, id = 42) {
  return { wrapperType: 'software', kind: 'software', trackId: id, trackName: `Localized ${country}`,
    trackViewUrl: storeUrl(country, id), bundleId: 'org.example.app', artistId: 73, artistName: 'Fixture Seller',
    sellerName: 'Fixture LLC', artistViewUrl: `https://apps.apple.com/${country}/developer/id73`,
    sellerUrl: home + '/', genreIds: ['6002'], genres: ['Utilities'], primaryGenreId: 6002, primaryGenreName: 'Utilities',
    description: `Privacy policy: ${home}/privacy`, artworkUrl100: home + '/icon.png',
    version: '2.0', price: 2, currency: country === 'us' ? 'USD' : 'CNY', releaseDate: '2023-01-01',
    currentVersionReleaseDate: '2025-01-01', averageUserRating: 4, userRatingCount: 10,
    languageCodesISO2A: ['EN', 'ZH'], supportedDevices: ['iPhone14,5', 'iPad13,1'] }
}
const response = (data: unknown, status = 200): Reply => ({
  status, bytes: Buffer.from(JSON.stringify(data)), headers: { 'content-type': 'application/json' }
})
function mock(handler: (url: URL) => Reply, config = options) {
  const send = vi.fn(async (url: URL) => url.pathname === '/robots.txt'
    ? { status: 200, bytes: Buffer.from('User-agent: *\nAllow: /'), headers: {} } : handler(url))
  const network = new Network(send, 0)
  return { network, send, adapter: new AppleCharts(network, config) }
}
function changePolicy(id: string, patch: Partial<NonNullable<Settings['source_policies']>[number]>): Settings {
  return { ...options, source_policies: options.source_policies!.map(p => p.source_id === id ? { ...p, ...patch } : p) }
}

describe('Apple catalog adapters', () => {
  it.each(queue.filter(c => c.category === 'all-apps'))('keeps original short ranks in $storefront $chart', async c => {
    const url = `https://rss.marketingtools.apple.com/api/v2/${c.storefront}/apps/${c.chart}/100/apps.json`
    const { adapter, send } = mock(u => response(feed(c, u.href)))
    const s = await adapter.capture(c, 100)
    expect(s).toMatchObject({ source: 'apple-rss', source_url: url, requested_device: 'iphone',
      source_device_scope: 'unspecified', device_evidence: null, limit: 100, metadata_retention_status: 'conditional' })
    expect(s.entries.map(e => [e.rank, e.app_id])).toEqual([[1, '42'], [2, '11'], [3, '42']])
    expect(s.entries[1].metadata).toMatchObject({ app_name: 'App 11', developer_name: 'Fixture Publisher',
      categories: ['Utilities'], source_type: 'apple-rss', app_store_url: storeUrl(c.storefront, 11), icon_url: null })
    expect(send.mock.calls.map(([u]) => u.href)).toEqual([new URL('/robots.txt', url).href, url])
  })
  it('isolates an unavailable feed and refuses to freeze a response without any ranks', async () => {
    const paid = { ...us, chart: 'top-paid' as const }
    const { adapter } = mock(u => u.pathname.includes('top-free') ? response(null, 404) : response(feed(paid, u.href)))
    await expect(adapter.capture(us, 100)).rejects.toThrow('http_404')
    expect((await adapter.capture(paid, 100)).entries).toHaveLength(3)
    await expect(mock(u => response(feed(us, u.href, []))).adapter.capture(us, 100)).rejects.toThrow('chart_empty_feed')
  })
  it('validates software identity and preserves nulls independently for each storefront', async () => {
    const { adapter, send } = mock(u => response({ resultCount: 1, results: [software(u.searchParams.get('country')!)] }))
    const [a, again, cn] = await Promise.all([adapter.metadata('42', 'us'), adapter.metadata('42', 'us'), adapter.metadata('42', 'cn')])
    expect(a).toMatchObject({ app_id: '42', app_name: 'Localized us', developer_id: '73', seller_name: 'Fixture LLC',
      developer_name: 'Fixture Seller', developer_store_url: 'https://apps.apple.com/us/developer/id73',
      seller_website_url: home + '/', developer_website_url: null, app_store_url: storeUrl('us', 42),
      bundle_id: 'org.example.app', primary_category: 'Utilities', primary_category_id: '6002',
      category_ids: ['6002'], categories: ['Utilities'], description: software('us').description, version: '2.0',
      price: 2, currency: 'USD', release_date: '2023-01-01', current_version_release_date: '2025-01-01',
      rating: 4, rating_count: 10, supported_languages: ['EN', 'ZH'], supported_devices: software('us').supportedDevices,
      privacy_policy_url: null, terms_of_use_url: null, source_type: 'apple-lookup' })
    expect(again.source_url).toBe(a.source_url)
    expect(cn).toMatchObject({ storefront: 'cn', currency: 'CNY', app_name: 'Localized cn' })
    await adapter.metadata('42', 'us')
    expect(send.mock.calls.filter(([u]) => u.pathname === '/lookup')).toHaveLength(2)
    const row = { ...software('us'), supportedDevices: undefined, sellerUrl: undefined }
    const parse = (rows: unknown[]) => parseLookup({ resultCount: rows.length, results: rows }, '42', 'us', lookupUrl('42', 'us'))
    expect(parse([row])).toMatchObject({ supported_devices: null, seller_website_url: null, privacy_policy_url: null })
    expect(() => parse([software('us', 11)])).toThrow('lookup_identity_mismatch')
    expect(() => parse([software('cn')])).toThrow()
    expect(() => parse([{ ...row, wrapperType: 'artist' }])).toThrow('invalid_software_response')
    expect(() => parse([])).toThrow('lookup_empty_storefront_result')
    await expect(mock(() => response(null, 410)).adapter.metadata('42', 'cn')).rejects.toThrow('lookup_gone_in_storefront')
    await expect(mock(() => response(null, 451)).adapter.metadata('42', 'cn')).rejects.toThrow('lookup_region_restricted')
  })
  it('retries transient errors, honors no-store and coalesces concurrent reads without sharing regions', async () => {
    let attempts = 0
    const { adapter } = mock(() => {
      if (!attempts++) return response(null, 503)
      return { ...response({ resultCount: 1, results: [software('us')] }), headers: { 'cache-control': 'no-store' } }
    })
    await Promise.all([adapter.metadata('42', 'us'), adapter.metadata('42', 'us')])
    await adapter.metadata('42', 'us')
    expect(attempts).toBe(3)
  })
  it.each(['app', 'developer'] as const)('maps %s searches to unranked regional leads using the Lookup schema', async by => {
    const { adapter, send } = mock(u => {
      const row = software(u.searchParams.get('country')!)
      return response({ resultCount: u.pathname === '/search' ? 2 : 1, results: u.pathname === '/search' ? [row, row] : [row] })
    }, changePolicy('apple-search', { access_status: 'allowed' }))
    const term = by === 'app' ? 'Fixture 应用' : 'Fixture Seller'
    const hits = await adapter.search(term, 'cn', 3, by)
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ query: term, storefront: 'cn', source_type: 'apple-search', chart_id: null, rank: null,
      discovered_at: expect.any(String) })
    const url = new URL(hits[0].source_url)
    expect(Object.fromEntries(url.searchParams)).toEqual({ term, country: 'cn', entity: 'software', media: 'software', limit: '3',
      ...(by === 'developer' ? { attribute: 'softwareDeveloper' } : {}) })
    const lookup = await adapter.metadata('42', 'cn')
    expect(hits[0].metadata).toEqual({ ...lookup, source_type: 'apple-search', source_url: url.href, collected_at: hits[0].discovered_at })
    await adapter.search(term, 'cn', 3, by)
    expect(send.mock.calls.filter(([u]) => u.pathname === '/search')).toHaveLength(1)
  })
})

describe('source decisions, retention and queue selection', () => {
  it('permits transient discovery without promoting unknown retention or publication rights', async () => {
    const cfg = changePolicy('apple-rss', { metadata_retention_status: 'needs_review' })
    const { adapter } = mock(u => response(feed(us, u.href)), cfg)
    expect(sourceDecision(cfg, 'apple-rss')).toMatchObject({ access: 'allowed', publication: 'unverified', permit: null })
    expect(await adapter.discoverChart(us, 3)).toHaveLength(3)
    await expect(adapter.capture(us, 3)).rejects.toThrow('metadata_retention_unverified')
    const restricted = mock(() => { throw Error('unexpected transport') })
    await expect(restricted.adapter.search('test', 'us', 1)).rejects.toThrow('robots_disallowed')
    await expect(restricted.adapter.capture({ ...us, category: '6002' }, 100)).rejects.toThrow('robots_disallowed')
    expect(restricted.send).not.toHaveBeenCalled()
    expect(options.source_approvals).toEqual([])
  })
  it('keeps known-ID lookups independent of discovery and selects a licensed snapshot after retention is restricted', async () => {
    const lookup = mock(() => response({ resultCount: 1, results: [software('us')] }),
      changePolicy('apple-lookup', { discovery_status: 'restricted', publication_status: 'unverified' }))
    expect((await lookup.adapter.metadata('42', 'us')).app_id).toBe('42')
    const db = await dataset()
    const rss = await mock(u => response(feed(us, u.href))).adapter.capture(us, 100)
    const imported = freezeSnapshot({ ...rss, source: 'licensed-provider', source_url: home + '/chart',
      rights_evidence: home + '/rights', source_device_scope: 'iphone', device_evidence: home + '/iphone',
      captured_at: at, metadata_retention_status: 'allowed', entries: [{ rank: 1, app_id: '15' }] })
    await db.saveSnapshot(imported)
    await db.saveSnapshot(rss)
    const cfg = changePolicy('apple-rss', { metadata_retention_status: 'restricted', publication_status: 'allowed' })
    expect(chartQueue(db, [us], cfg)[0]).toMatchObject({ status: 'ready', snapshot: { id: imported.id } })
    const network = mock(() => { throw Error('unexpected network access') }, cfg)
    await expect(network.adapter.capture(us, 100)).rejects.toThrow('metadata_retention_restricted')
    expect(network.send).not.toHaveBeenCalled()
    await db.saveTask({ ...newTask(us, db), workflow: 'agent', status: 'running', snapshot_id: rss.id })
    expect(chartQueue(db, [us], cfg)[0]).toMatchObject({ status: 'blocked', pin: rss.id, restriction: 'metadata_retention_restricted' })
    expect(db.regions.size).toBe(0)
  })
  it.each(['success', 'empty', 'invalid'] as const)('keeps regional RSS discovery after %s Lookup', async mode => {
    const db = await dataset()
    const { adapter, network } = mock(u => {
      if (u.pathname !== '/lookup') return response(feed(us, u.href))
      if (mode === 'empty') return response({ resultCount: 0, results: [] })
      if (mode === 'invalid') return response({ resultCount: 1, results: [software('cn')] })
      return response({ resultCount: 1, results: [software('us')] })
    })
    const snap = await adapter.capture(us, 100)
    await stageRegion(db, snap, snap.entries[0], { sourcePolicy: options, adapter, network,
      browser: false, grants: [], sites: [], checks: new Map(), maxDepth: 2, maxPages: 2 })
    const app = db.apps.get('ios:42:us')!
    expect(app).toMatchObject({ app_id: '42', storefront: 'us', metadata_status: 'success', collection_source: 'chart',
      metadata_rights: [], description: null, icon_url: null, developer_website_url: null })
    expect(app.metadata_uses?.every(u => u.status === 'conditional')).toBe(true)
    if (mode === 'success') {
      expect(app).toMatchObject({ app_name: 'Localized us', supported_devices: software('us').supportedDevices,
        seller_website_url: home + '/', privacy_policy_url: home + '/privacy' })
      expect(app.metadata_evidence).toEqual([snap.source_url, lookupUrl('42', 'us')])
    } else {
      expect(app.app_name).toBe('App 42')
      expect(app.problems[0].stage).toBe('metadata')
    }
    expect(snap).toMatchObject({ source_device_scope: 'unspecified', device_evidence: null })
    expect(snap.entries[0].rank).toBe(1)
    expect(db.docs.size).toBe(0)
    expect(db.regions.size).toBe(0)
  })
  it('re-evaluates old blocks without acquiring work and skips reviewed restrictions across restarts', async () => {
    const db = await dataset()
    const old = { ...newTask(us, db), status: 'blocked' as const, reason: 'chart_source_permission_unverified' }
    await db.saveTask(old)
    const jobs = chartQueue(db, queue, options)
    expect(jobs.filter(j => j.status === 'pending_snapshot')).toHaveLength(4)
    expect(jobs.filter(j => j.restriction === 'robots_disallowed')).toHaveLength(100)
    expect(jobs.filter(j => j.restriction === 'kids_chart_requires_licensed_import')).toHaveLength(4)
    expect(jobs[0]).toMatchObject({ status: 'pending_snapshot', source_status: 'source_available' })
    expect(firstEntry(db, jobs[0])).toBeUndefined()
    expect(queueStatus(db, jobs, new Map())).toMatchObject({ charts_without_rankings: 108, known_remaining_regions: 0,
      remaining_regions: null, resume_position: { app_id: null, rank: null, snapshot_id: null } })
    expect(db.tasks.get('us.top-free.all-apps')).toEqual(old)
    await db.saveTask({ ...old, reason: 'http_403', source_review: chartReview(options, us) })
    const revised = chartQueue(db, queue, options)
    expect(revised[0].restriction).toBe('http_403')
    expect(chooseChart(revised, new Map())?.chart).toMatchObject({ storefront: 'us', chart: 'top-paid', category: 'all-apps' })
    const review = changePolicy('apple-rss', { reviewed_at: '2026-12-04' })
    expect(chartQueue(db, [us], review)[0].status).toBe('pending_snapshot')
    expect(db.apps.size + db.regions.size + db.snapshots.size).toBe(0)
  })
  it('keeps a historical hash, explicit iPhone evidence and ranks through a disk round trip', async () => {
    const db = await dataset(), base = 'https://example.org/'
    const old = freezeSnapshot({ storefront: 'us', chart: 'top-free', category: 'all-apps', device: 'iphone',
      captured_at: at, source_url: base + 'chart', rights_evidence: base + 'license', device_evidence: base + 'iphone',
      source: 'authorized-import', limit: 100, entries: [{ rank: 1, app_id: '42', metadata: metadataSchema.parse({
        platform: 'ios', storefront: 'us', app_id: '42', app_name: 'Fixture', source_url: base + 'chart' }) }] })
    expect(old.id).toBe('417b95f8cb4bc18fe6f16a1c1e296fd62192669e6330c63a856cea8a82f7ba58')
    await db.saveSnapshot(old)
    await db.reindex()
    const disk = await new Dataset(db.root).open(false)
    expect(snapshotDevice(disk.snapshots.get(old.id)!)).toBe('iphone')
    expect(chartQueue(disk, [us], options)[0]).toMatchObject({ status: 'ready', snapshot: { id: old.id } })
    expect(await disk.validate()).toMatchObject({ valid: true, regions: 0 })
  })
  it('accepts a licensed Kids import independently of Apple endpoints and rejects unranked input', async () => {
    const db = await dataset(), file = join(db.root, 'input.json')
    const data = { ...us, category: 'kids', source: 'licensed-fixture', source_url: home + '/kids',
      device_evidence: home + '/scope', rights_evidence: home + '/terms', limit: 100, captured_at: at,
      source_device_scope: 'iphone', entries: [{ app_id: '42', rank: 1 }] }
    await writeFile(file, JSON.stringify(data))
    const { charts } = await readImport(file, 'chart')
    await db.saveSnapshot(charts[0])
    expect(chartQueue(db, [data], options)[0]).toMatchObject({ status: 'ready', restriction: null })
    for (const source_url of ['https://itunes.apple.com/search?term=example', feedUrl(us, 100)]) {
      await writeFile(file, JSON.stringify({ ...data, source_url }))
      await expect(readImport(file, 'chart')).rejects.toThrow()
    }
  })
  it('checks an observed page and every redirect against the reviewed site scope and explicit denials', async () => {
    const site = { url: home + '/legal', scope: 'path_prefix' as const, redirects: [], allow_discovery: true,
      evidence: home + '/access', reviewed_at: '2026-12-03' }
    const denied = { ...site, url: home + '/legal/private', scope: 'url' as const, allow_discovery: false }
    const { network, send } = mock(u => u.pathname === '/legal/redirect'
      ? { ...response(null, 302), headers: { location: denied.url } } : response('links only'))
    const access = { network, sites: [site, denied] }
    await readDiscoveryPage(home + '/legal/privacy', access)
    await expect(readDiscoveryPage(home + '/legal/private', access)).rejects.toThrow('source_permission_denied')
    await expect(readDiscoveryPage(home + '/legal/redirect', access)).rejects.toThrow('access_not_reviewed')
    await expect(readDiscoveryPage(home + '/legalese', access)).rejects.toThrow('website_permission_unverified')
    expect(send.mock.calls.map(([u]) => u.pathname)).toEqual(['/robots.txt', '/legal/privacy', '/legal/redirect'])
    const db = await dataset()
    expect(await readdir(db.root)).toEqual([])
    await expect(readFile(join(db.root, 'state/checkpoint.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
