import { mkdtemp, readFile, rm, writeFile, mkdir, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonical, hash, permission, Issue } from '../src/model.ts'
import { Network, type Page } from '../src/network.ts'
import { extractLegal } from '../src/extractor/legal.ts'
import { Dataset, readLegalFront } from '../src/storage/legal.ts'
import {
  AppleCharts,
  configuration,
  feedUrl,
  freezeSnapshot,
  parseFeed,
  parseLookup
} from '../src/sources/apple/charts.ts'
import { appInput, readImport } from '../src/sources/import.ts'
import {
  metadataSchema,
  regionKey,
  standardEula,
  type Chart,
  type Snapshot
} from '../src/validators/legal.ts'
import { importApp, processRegion, type RunOptions } from '../src/discovery/process.ts'
import { discoverLinks, metadataLinks } from '../src/discovery/links.ts'
import { statistics, writeReports } from '../src/reporting/summary.ts'
import { runChart } from '../src/cli/queue.ts'

const host = 'https://example.org',
  privacy = host + '/privacy.md',
  terms = host + '/terms.md',
  at = '2026-12-01T00:00:00.000Z'
const privacyText =
  '# Privacy Policy\n\n1. We process your personal data on your device. You may request deletion of your personal information.\n'
const termsText =
  '# Terms of Use\n\nYou agree to use the service only as licensed. You are responsible for your conduct. The publisher disclaims liability.\n'
const chinese =
  '# 用户协议\n\n本协议适用于本软件的所有用户。您同意遵守本协议，用户不得侵犯其他用户的权利，您应当承担相应的法律责任。\n\n一、服务范围\n\n公司应当遵守本协议的约定。\n\n最后更新日期：2026年1月2日\n'
const chart: Chart = { storefront: 'us', chart: 'top-free', category: 'all-apps', device: 'iphone' }
const dirs: string[] = []
async function fresh() {
  const root = await mkdtemp(join(tmpdir(), 'legal-test-'))
  dirs.push(root)
  return new Dataset(root)
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})
const page = (raw: string, url = privacy, ct = 'text/markdown'): Page => ({
  bytes: Buffer.from(raw),
  url,
  status: 200,
  headers: { 'content-type': ct }
})
const grant = (url: string) =>
  permission.parse({
    url,
    license: 'Fixture license',
    attribution: 'Fixture author',
    access_terms: host + '/access',
    evidence: host + '/license',
    reviewed_at: '2026-12-01',
    allow_fetch: true,
    allow_retention: true
  })
function fixture(app_id: string, storefront: 'us' | 'cn' = 'us', policy = privacy) {
  return appInput.parse({
    metadata: {
      platform: 'ios',
      app_id,
      storefront,
      app_name: 'Fixture ' + app_id,
      source_url: host + '/metadata',
      privacy_policy_url: policy,
      developer_id: '99'
    },
    rights_evidence: host + '/license',
    document_language: 'en'
  })
}
function snap(ids = ['11', '12'], c = chart) {
  return freezeSnapshot({
    ...c,
    source: 'authorized-import',
    source_url: host + '/chart',
    device_evidence: host + '/iphone',
    rights_evidence: host + '/license',
    captured_at: at,
    limit: Math.max(1, ids.length),
    entries: ids.map((id, i) => ({ rank: i + 1, app_id: id }))
  })
}
function options(
  body: (url: string) => string = (url: string) => (url === privacy ? privacyText : termsText)
): RunOptions {
  const network = new Network(
    async (u) => (u.pathname === '/robots.txt' ? page('', u.href, 'text/plain') : page(body(u.href), u.href)),
    0
  )
  return {
    network,
    adapter: {
      capture: async () => snap(),
      metadata: async (id, s) => ({ ...fixture(id, s).metadata, metadata_status: 'success' })
    },
    browser: false,
    metadataRights: host + '/license',
    maxPages: 10,
    maxDepth: 2,
    sites: [],
    grants: [grant(privacy), grant(terms)],
    checks: new Map()
  }
}

describe('official chart and regional metadata contracts', () => {
  it('expands configured order with independent category tasks, no game subcategories', async () => {
    const c = await configuration('config')
    expect(c.queue[0]).toEqual({ ...chart, requested_device: 'iphone' })
    expect(c.queue.length).toBe(4 * (Object.keys(c.categories).length + 1))
    expect(c.queue.filter((x) => x.category === 'all-apps').map((x) => [x.storefront, x.chart])).toEqual([
      ['us', 'top-free'],
      ['us', 'top-paid'],
      ['cn', 'top-free'],
      ['cn', 'top-paid']
    ])
    expect(c.options.source_approvals).toEqual([])
  })
  it('keeps feed order including duplicates, refuses mismatched storefront, type and category', () => {
    const u = feedUrl(chart, 2),
      r = { kind: 'apps', name: 'Fixture', id: '11', url: 'https://apps.apple.com/us/app/fixture/id11' }
    const feed = { id: u, title: 'Top Free Apps', country: 'us', results: [r, r, { ...r, id: '12' }] }
    expect(parseFeed({ feed }, chart, u, 2).map((e) => [e.rank, e.app_id])).toEqual([
      [1, '11'],
      [2, '11']
    ])
    for (const change of [{ country: 'cn' }, { title: 'Top Paid Apps' }, { id: u + '/bad' }])
      expect(() => parseFeed({ feed: { ...feed, ...change } }, chart, u, 2)).toThrow()
    expect(() => parseFeed({ feed }, { ...chart, category: '6002' }, u, 2)).toThrow()
    expect(() => freezeSnapshot({ ...snap(), entries: [{ rank: 2, app_id: '11' }] })).toThrow()
  })
  it('accepts identifiable legacy category feeds and rejects a substituted genre', () => {
    const c = { ...chart, category: '6002' },
      u = feedUrl(c, 1),
      r = {
        id: { attributes: { 'im:id': '11' }, label: 'https://apps.apple.com/us/app/name/id11' },
        'im:name': { label: 'Fixture' }
      }
    expect(parseFeed({ feed: { id: { label: u }, entry: [r] } }, c, u, 1)[0].app_id).toBe('11')
    expect(() =>
      parseFeed({ feed: { id: { label: u.replace('6002', '6013') }, entry: [r] } }, c, u, 1)
    ).toThrow('wrong_chart_identity')
  })
  it('parses Lookup without inventing legal links, localized commercial data or IAP', () => {
    const r = {
      kind: 'software',
      wrapperType: 'software',
      trackId: 11,
      trackName: '原名',
      trackViewUrl: 'https://apps.apple.com/cn/app/fixture/id11',
      artistId: 22,
      price: 0,
      sellerUrl: host + '/',
      description: '原文\n第二行'
    }
    const m = parseLookup({ resultCount: 1, results: [r] }, '11', 'cn', host)
    expect(m).toMatchObject({
      app_id: '11',
      developer_id: '22',
      is_free: true,
      description: r.description,
      app_website_url: null,
      seller_website_url: host + '/',
      developer_website_url: null,
      eula_url: null,
      privacy_policy_url: null,
      has_in_app_purchases: null
    })
    expect(() => parseLookup({ resultCount: 1, results: [r] }, '11', 'us', host)).toThrow()
    expect(() => metadataSchema.parse({ ...m, app_id: '../../42' })).toThrow()
  })
  it('continues to honor unconfigured sources and reviewed legacy metadata approvals', async () => {
    const send = vi.fn(),
      net = new Network(send, 0)
    await expect(new AppleCharts(net, []).capture(chart, 1)).rejects.toThrow('permission_unverified')
    await expect(
      new AppleCharts(new Network(async u => u.pathname === '/robots.txt' ? page('') : page(JSON.stringify({
        feed: { id: u.href, country: 'us', title: 'Top Free Apps', results: [{ kind: 'apps', id: '11',
          name: 'Fixture', url: 'https://apps.apple.com/us/app/fixture/id11' }] }
      })), 0), [
        {
          source: 'apple-rss',
          allow_internal_metadata: true,
          reviewed_at: '2026-12-01',
          evidence: host,
          device_evidence: null
        }
      ]).capture(chart, 1)
    ).resolves.toMatchObject({ source_device_scope: 'unspecified', device_evidence: null })
    expect(send).not.toHaveBeenCalled()
  })
  it('imports licensed app JSON, JSONL, CSV and one-row-per-rank CSV snapshots', async () => {
    const db = await fresh(),
      row = fixture('11')
    for (const [ext, content] of [
      ['json', JSON.stringify([row])],
      ['jsonl', JSON.stringify(row) + '\n'],
      [
        'csv',
        'app_id,storefront,platform,app_name,source_url,rights_evidence\n11,us,ios,Fixture,https://example.org/src,https://example.org/license\n'
      ]
    ]) {
      const file = join(db.root, 'in.' + ext)
      await writeFile(file, content)
      expect((await readImport(file, 'apps')).apps[0].metadata.app_id).toBe('11')
    }
    const csv =
      'storefront,device,chart,category,source,source_url,rights_evidence,device_evidence,captured_at,limit,rank,app_id\nus,iphone,top-free,6002,provider,https://example.org/chart,https://example.org/license,https://example.org/iphone,' +
      at +
      ',2,1,11\n'
    const path = join(db.root, 'chart.csv')
    await writeFile(path, csv)
    expect((await readImport(path, 'chart')).charts[0].entries).toEqual([
      { rank: 1, app_id: '11', metadata: undefined }
    ])
  })
})

describe('legal discovery and normalization', () => {
  it('retains original and resolved identities, query language/version and an exact Apple reference', async () => {
    const db = await fresh(),
      a = await importApp(db, fixture('11'))
    a.description = `用户协议： ${host}/agreement?lang=zh&v=2\nPrivacy choices: ${host}/choices`
    metadataLinks(a, 'lookup')
    expect(a.user_agreement_url).toContain('lang=zh&v=2')
    discoverLinks(
      a,
      page(
        `<footer><a href="/terms?lang=en">Terms of Use</a><a href="https://other.example.org/terms">Terms of Service</a></footer><a href="${standardEula}">EULA</a>`,
        host,
        'text/html'
      ),
      'website',
      new Set()
    )
    expect(a.links).toContainEqual(
      expect.objectContaining({
        field: 'terms_of_use_url',
        discovery_method: 'footer',
        discovered_from: host + '/',
        original_url: host + '/terms?lang=en',
        resolved_url: null
      })
    )
    expect(a.terms_of_service_url).toBeNull()
    expect(a.eula_url).toBe(standardEula)
    expect(canonical(host + '/p?lang=zh&v=2&utm_source=x#h')).toBe(host + '/p?lang=zh&v=2')
  })
  it('extracts clean HTML with significant footer, quotes, ordered lists, tables, dates and links', () => {
    const h =
      '<html lang="zh-CN"><nav>广告</nav><main><header><h1>隐私政策</h1></header><p>我们收集个人信息并承担数据保护责任。</p><h2>一、数据</h2><ol start="3"><li>姓名</li></ol><blockquote>保留原文。</blockquote><table><tr><th>数据</th><th>期限</th></tr><tr><td>姓名</td><td>三年</td></tr></table><a href="../contact">联系</a><p>生效日期：2026年1月1日</p><p>最后更新日期：2026年2月1日</p></main><footer>法律声明：本公司承担上述责任。</footer><script>bad()</script></html>'
    const d = extractLegal(page(h, privacy, 'text/html'))[0]
    expect(d).toMatchObject({
      document_type: 'privacy_policy',
      effective_date: '2026年1月1日',
      last_updated_date: '2026年2月1日',
      language: 'zh-CN'
    })
    for (const s of ['## 一、数据', '3.', '> 保留原文。', '| 数据 | 期限 |', '法律声明', host + '/contact'])
      expect(d.body).toContain(s)
    expect(d.body).not.toMatch(/广告|bad\(/)
  })
  it('extracts Chinese text, GBK declarations and original English Markdown', () => {
    expect(extractLegal(page(chinese, terms, 'text/plain; charset=utf-8'))[0]).toMatchObject({
      document_type: 'user_agreement',
      last_updated_date: '2026年1月2日'
    })
    const gbk = Buffer.from('d2fecbbdd5feb2df', 'hex')
    const p = page('', privacy, 'text/html')
    p.bytes = Buffer.concat([
      Buffer.from('<meta charset="gbk"><main><h1>'),
      gbk,
      Buffer.from(
        '</h1><p>We collect personal data only when you use this service. We store your information on your own device.</p></main>'
      )
    ])
    expect(extractLegal(p)[0].title).toBe('隐私政策')
    expect(extractLegal(page(termsText, terms))[0].body).toBe(termsText)
  })
  it('splits independently titled whole documents and retains shared introductions in combined text', () => {
    const both = privacyText + '\n' + termsText
    expect(extractLegal(page(both)).map((d) => d.slot)).toEqual(['privacy_policy', 'terms_of_use'])
    const combined =
      '# Legal Agreements\n\nThese agreements apply together.\n\n' + both.replace(/^# /gm, '## ')
    expect(extractLegal(page(combined))[0]).toMatchObject({
      document_type: 'combined_legal_document',
      included_types: ['privacy_policy', 'terms_of_use'],
      body: combined
    })
  })
  it.each([
    ['# Home\n\nSee our Privacy Policy and information about services.', 'text/markdown'],
    ['<h1>Privacy Policy</h1><input type=password><p>We process your personal data.</p>', 'text/html'],
    ['# Terms of Use\n\nDownloads and pictures.', 'text/plain'],
    ['%PDF-x', 'application/pdf'],
    ['<title>404 Not Found</title><h1>Privacy Policy</h1><p>We collect data.</p>', 'text/html']
  ])('rejects non-document or inaccessible content', (body, ct) =>
    expect(() => extractLegal(page(body, privacy, ct))).toThrow()
  )
  it('recognizes a custom EULA and leaves an absent Apple reference unknown', async () => {
    const d = extractLegal(
      page(
        '# End User License Agreement\n\nThe publisher grants a limited license to use the service. You may not redistribute the software.\n',
        terms
      )
    )[0]
    expect(d.document_type).toBe('custom_eula')
    const db = await fresh(),
      row = await importApp(db, fixture('11'))
    await processRegion(db, row, options())
    expect(row.eula_status).toBe('not_found')
    expect(statistics(db).apple_standard_eula_references).toBe(0)
  })
})

describe('incremental storage, queue and reporting', () => {
  it('keeps regions independent, shares identical bodies across apps and URLs, retains A → B → A', async () => {
    const db = await fresh(),
      o = options()
    let text = privacyText
    o.network = options(() => text).network
    const other = host + '/shared.md'
    o.grants.push(grant(other))
    const us = await importApp(db, fixture('11')),
      cn = await importApp(db, fixture('11', 'cn')),
      second = await importApp(db, fixture('12', 'us', other))
    await processRegion(db, us, o)
    await processRegion(db, second, o)
    text = privacyText + '\nExtra regional clause.\n'
    await processRegion(db, cn, o)
    await processRegion(db, us, o, 'refresh')
    text = privacyText
    await processRegion(db, us, o, 'refresh')
    await processRegion(db, us, o, 'refresh')
    await db.reindex()
    const re = await new Dataset(db.root).open()
    expect(await re.validate()).toMatchObject({ apps: 2, regions: 3, markdown: 2 })
    expect(us.observations.map((o) => o.version)).toEqual([1, 2, 3])
    expect(cn.observations).toHaveLength(1)
    expect(re.indexes()['document-sources'].length).toBe(4)
    const raw = await readFile(join(db.root, 'documents', hash(privacyText) + '.md'), 'utf8'),
      doc = readLegalFront(raw)
    expect(doc.front).not.toHaveProperty('app_id')
    expect(hash(doc.body)).toBe(doc.front.content_hash)
    expect(await readdir(join(db.root, 'developers'))).toContain('99.json')
  })
  it('commits partial work, retries only unfinished documents and reuses completed apps on resume', async () => {
    const db = await fresh(),
      i = fixture('11')
    i.metadata.terms_of_use_url = terms
    const row = await importApp(db, i),
      o = options()
    const calls: string[] = []
    let offline = true
    o.network = new Network(async (u) => {
      if (u.pathname === '/robots.txt') return page('')
      calls.push(u.href)
      if (u.href === terms && offline) throw new Issue('network_error', 'failed')
      return page(u.href === privacy ? privacyText : termsText, u.href)
    }, 0)
    await processRegion(db, row, o)
    expect(row.privacy_policy_status).toBe('success')
    expect(row.terms_status).toBe('failed')
    const re = await new Dataset(db.root).open()
    expect(re.docs.size).toBe(1)
    offline = false
    await processRegion(re, re.apps.get(regionKey(row))!, o, 'retry')
    expect(calls.filter((u) => u === privacy)).toHaveLength(1)
    expect(re.indexes().failed).toHaveLength(0)
    const prior = await readFile(join(db.root, 'apps/11/us.json'), 'utf8')
    await processRegion(re, re.apps.get(regionKey(row))!, o)
    expect(await readFile(join(db.root, 'apps/11/us.json'), 'utf8')).toBe(prior)
  })
  it('replays an interrupted transaction, repairs damaged indexes and detects tampered Markdown', async () => {
    const db = await fresh(),
      row = await importApp(db, fixture('11')),
      saved = db.accept(row, privacy, privacy, extractLegal(page(privacyText))[0], grant(privacy))
    await mkdir(join(db.root, 'state'), { recursive: true })
    await writeFile(join(db.root, 'state/transaction.json'), JSON.stringify({ app: row, documents: [saved] }))
    await expect(new Dataset(db.root).open(false)).rejects.toThrow('pending_transaction')
    const re = await new Dataset(db.root).open()
    await re.validate()
    await writeFile(join(db.root, 'indexes/app-documents.jsonl'), '')
    await expect(re.validate()).rejects.toThrow('index_mismatch')
    await re.reindex()
    await re.validate()
    const path = join(db.root, 'documents', saved.front.id + '.md')
    await writeFile(path, (await readFile(path, 'utf8')) + 'X')
    await expect(new Dataset(db.root).open()).rejects.toThrow('body_hash_mismatch')
  })
  it('freezes chart ranks including repeats and measures coverage on distinct ranked regions', async () => {
    const db = await fresh(),
      o = options(),
      s = snap(['11', '11', '12'])
    o.adapter.capture = vi.fn(async () => s)
    o.adapter.metadata = async (id, country) => {
      if (id === '12') throw new Issue('lookup_failure', 'failed')
      return { ...fixture(id, country).metadata, metadata_status: 'success' }
    }
    const report = join(db.root, 'reports'),
      t = await runChart(db, chart, o, 3, 2, report, 'run')
    expect(t.status).toBe('partial')
    const stats = statistics(db, t)
    expect(stats).toMatchObject({
      original_rank_count: 3,
      new_apps: 2,
      duplicate_apps: 1,
      markdown_files: 1,
      privacy_url_coverage: { numerator: 1, denominator: 2, percent: 50 },
      privacy_body_success: { numerator: 1, denominator: 1 },
      failed: 1
    })
    const re = await new Dataset(db.root).open()
    const task = re.tasks.values().next().value!
    task.status = 'running'
    task.processed = ['11']
    await re.saveTask(task)
    o.adapter.capture = vi.fn(async (): Promise<Snapshot> => {
      throw new Error('snapshot changed')
    })
    await runChart(re, chart, o, 3, 1, report, 'resume')
    expect(o.adapter.capture).not.toHaveBeenCalled()
    expect(re.snapshots.get(s.id)?.entries).toHaveLength(3)
    expect(await re.validate()).toMatchObject({ snapshots: 1 })
    expect(
      JSON.parse(await readFile(join(report, 'collection-summary.json'), 'utf8')).original_rank_count
    ).toBe(3)
  })
  it('stores blocked tasks with no fabricated ranks and denies missing retention grants', async () => {
    const db = await fresh(),
      o = options()
    o.adapter.capture = async () => {
      throw new Issue('chart_source_permission_unverified')
    }
    const reports = join(db.root, 'reports'),
      t = await runChart(db, chart, o, 1, 1, reports, 'run')
    expect(t.status).toBe('blocked')
    const app = await importApp(db, fixture('11'))
    o.grants = []
    await processRegion(db, app, o)
    expect(db.docs.size).toBe(0)
    expect(app.privacy_policy_status).toBe('blocked')
    expect(statistics(db, t).privacy_url_coverage.percent).toBeNull()
    expect((await writeReports(reports, db)).blocked).toBe(2)
  })
})

it('retains a first-party policy with no original title as null', () => {
  const body =
    'IceCubesApp does not collect or process any personal information from its users. All data stays with the selected service.\n'
  expect(extractLegal(page(body))[0]).toMatchObject({ title: null, document_type: 'privacy_policy', body })
})

it('shares one page and depth budget between a publisher site and discovered legal pages', async () => {
  const db = await fresh(),
    input = fixture('21')
  input.metadata.app_website_url = host + '/about'
  input.metadata.privacy_policy_url = null
  const o = options(),
    requests: string[] = []
  o.maxPages = 2
  o.sites = [host + '/about', host + '/legal'].map((url) => ({
    url,
    evidence: host + '/permission',
    allow_discovery: true,
    reviewed_at: '2026-12-01',
    redirects: []
  }))
  o.network = new Network(async (u) => {
    if (u.pathname === '/robots.txt') return page('')
    requests.push(u.pathname)
    if (u.pathname === '/about')
      return page('<footer><a href="/legal">Legal</a></footer>', u.href, 'text/html')
    if (u.pathname === '/legal')
      return page(
        '<a href="/terms.md">Terms of Use</a><a href="/privacy.md">Privacy Notice</a>',
        u.href,
        'text/html'
      )
    return page(termsText, u.href)
  }, 0)
  const app = await importApp(db, input)
  await processRegion(db, app, o)
  expect(requests).toEqual(['/about', '/legal'])
  expect(app.terms_of_use_url).toBe(terms)
  expect(db.docs.size).toBe(0)
})
it('keeps a redirect change with identical content as another source and removes obsolete split slots from current counts', async () => {
  const db = await fresh(),
    input = fixture('24'),
    app = await importApp(db, input),
    o = options()
  let data = privacyText + '\n' + termsText
  o.network = options(() => data).network
  await processRegion(db, app, o)
  expect(db.indexes()['app-documents'].filter((r) => 'current' in r && r.current)).toHaveLength(2)
  data =
    '# Legal Agreements\n\nShared opening.\n\n' + (privacyText + '\n' + termsText).replace(/^# /gm, '## ')
  await processRegion(db, app, o, 'refresh')
  expect(db.indexes()['app-documents'].filter((r) => 'current' in r && r.current)).toHaveLength(1)
  const newUrl = host + '/revised-location.md'
  o.grants = [{ ...grant(privacy), redirects: [newUrl] }]
  o.network = new Network(
    async (u) =>
      u.pathname === '/robots.txt'
        ? page('')
        : u.href === privacy
          ? { ...page(''), status: 302, headers: { location: newUrl } }
          : page(data, u.href),
    0
  )
  await processRegion(db, app, o, 'refresh')
  expect(app.observations).toHaveLength(3)
  expect(app.document_sources.some((s) => s.resolved_url === newUrl)).toBe(true)
  await db.reindex()
  await db.validate()
})
it.skipIf(!process.env.COLLECTOR_TEST_BROWSER)(
  'renders an expressly approved dynamic terms page through the legal pipeline',
  async () => {
    const db = await fresh(),
      input = fixture('22')
    input.metadata.privacy_policy_url = null
    input.metadata.terms_of_use_url = terms
    const app = await importApp(db, input),
      o = options()
    o.browser = true
    o.grants = [{ ...grant(terms), browser_assets: [] }]
    const html =
      '<main></main><script>document.querySelector("main").innerHTML="<h1>Terms of Use</h1><p>You agree to comply with these terms of use whenever you use this service. You are responsible for ensuring compliance with the license governing your use.</p>"</script>'
    o.network = new Network(
      async (u) => (u.pathname === '/robots.txt' ? page('') : page(html, terms, 'text/html')),
      0
    )
    await processRegion(db, app, o)
    expect(app.terms_status).toBe('success')
    expect([...db.docs.values()][0].document_type).toBe('terms_of_use')
  }
)

it('resumes an interrupted refresh after the last durable document without fetching it twice', async () => {
  const db = await fresh(),
    input = fixture('27')
  input.metadata.terms_of_use_url = terms
  const app = await importApp(db, input),
    o = options()
  await processRegion(db, app, o)
  const original = db.saveApp.bind(db),
    urls: string[] = []
  o.network = new Network(async (u) => {
    if (u.pathname === '/robots.txt') return page('')
    urls.push(u.href)
    return page(
      (u.href === privacy ? privacyText : termsText) + '\nNew section with the amended conditions.\n',
      u.href
    )
  }, 0)
  const stop = vi.spyOn(db, 'saveApp').mockImplementation(async (row, docs) => {
    await original(row, docs)
    if (docs?.length) throw new Error('interrupted after commit')
  })
  await expect(processRegion(db, app, o, 'refresh')).rejects.toThrow('interrupted')
  stop.mockRestore()
  const reload = await new Dataset(db.root).open()
  await processRegion(reload, reload.apps.get(regionKey(app))!, o)
  expect(urls).toEqual([privacy, terms])
  expect(reload.apps.get(regionKey(app))?.operation).toBeNull()
  await reload.reindex()
  await reload.validate()
})
