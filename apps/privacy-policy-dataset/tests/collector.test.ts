import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonical, hash, metadata, permission, publicAddress } from '../src/model.ts'
import { Network, type Page, type Reply } from '../src/network.ts'
import { discover, imported } from '../src/sources.ts'
import { extract } from '../src/extract.ts'
import { collect } from '../src/collect.ts'
import { compareBlocks, compareSources } from '../src/quality.ts'
import { exclusive, readFront, Store } from '../src/store.ts'

const base = 'https://publisher.example.org/policies/privacy.md'
const doc =
  '# Privacy Policy\n\nWe do not collect or share your personal information. All processing stays on your device.\n\nEffective date: January 1, 2024.\n'
const grant = (url = base) =>
  permission.parse({
    url,
    license: 'fixture permission',
    attribution: 'Test author',
    evidence: 'https://publisher.example.org/license',
    access_terms: 'https://publisher.example.org/terms',
    reviewed_at: '2026-12-01',
    allow_fetch: true,
    allow_retention: true,
  })
const app = (id: string, url = base) =>
  metadata.parse({
    app_id: id,
    platform: 'ios',
    app_name: 'Test ' + id,
    privacy_policy_url: url,
    category: 'Utilities',
  })
function reply(text: string, mime = 'text/markdown', status = 200): Reply {
  return { bytes: Buffer.from(text), status, headers: { 'content-type': mime } }
}
const page = (text: string, mime = 'text/markdown'): Page => ({ ...reply(text, mime), url: base })
const dirs: string[] = []
async function fresh() {
  const dir = await mkdtemp(join(tmpdir(), 'policy-vitest-'))
  dirs.push(dir)
  return new Store(dir)
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})
const options = { limit: 50, concurrency: 3, resume: false, retry: false, dryRun: false, browser: false }
const allowAll = (url: URL) => url.pathname === '/robots.txt'
const good = (body = doc) =>
  new Network(async (u) => (allowAll(u) ? reply('', 'text/plain', 404) : reply(body)), 0)

describe('normalization', () => {
  it('preserves legal structure, original title, contact details and effective date', () => {
    const html = `<html lang="en"><title>Publisher</title><nav>Store</nav><main><header><h1>Privacy Policy</h1></header><p>We collect your personal data as described here.</p><h2>Your rights</h2><ol><li>Ask for access</li></ol><ul><li>Ask for deletion</li></ul><table><tr><th>Data</th><th>Use</th></tr><tr><td>Email</td><td>Contact</td></tr></table><p>Effective date: January 1, 2024</p><p><a href="../contact">Contact</a> or <a href="mailto:privacy@example.org">privacy@example.org</a></p><footer>Legal notice: all rights reserved.</footer></main><div class="cookie-banner">Accept all</div><script>irrelevant()</script></html>`
    const out = extract(page(html, 'text/html'))
    expect(out.language).toBe('en')
    expect(out.effective_date).toBe('January 1, 2024')
    for (const piece of [
      '# Privacy Policy',
      '## Your rights',
      'Ask for access',
      'Ask for deletion',
      '| Data | Use |',
      'https://publisher.example.org/contact',
      'mailto:privacy@example.org',
      'Legal notice',
    ])
      expect(out.body).toContain(piece)
    expect(out.body).not.toMatch(/Accept all|irrelevant|Store/)
  })
  it('keeps Markdown intact apart from newlines and link destinations', () => {
    const body =
      doc +
      '[Read](../terms "Terms")\n\n[Reference]: /d\n\n`[code](../example)`\n\n| A | B |\n|---|---|\n| 1 | 2 |\n'
    expect(extract(page(body.replaceAll('\n', '\r\n'))).body).toBe(
      body
        .replace('../terms', 'https://publisher.example.org/terms')
        .replace(']: /d', ']: https://publisher.example.org/d')
    )
    expect(
      extract({ ...page(doc, 'text/plain'), url: 'https://publisher.example.org/privacy.txt' }).body
    ).toBe(doc)
  })
  it('converts embedded publisher headings without consuming adjacent Markdown clauses', () => {
    const mixed =
      '<h1 align="center">Privacy Policy</h1>\n\n<h3>How we collect data</h3>\nWe do not collect your personal information. Contact us for a copy.\n'
    expect(extract(page(mixed)).body).toContain(
      '### How we collect data\n\nWe do not collect your personal information.'
    )
  })
  it('preserves an introduction outside main and rejects drafts and a different store edition', () => {
    const html =
      '<title>Privacy Policy — Publisher</title><header><h1>Your privacy</h1><p>We do not collect your personal data at any time.</p></header><main><h2>Local storage</h2><p>All data stays on the device. Contact our office if you have questions about deletion.</p></main>'
    expect(extract(page(html, 'text/html')).body).toContain(
      'We do not collect your personal data at any time.'
    )
    expect(() => extract(page(doc + '\n> **Draft.** The bracketed fields must be completed.'))).toThrow(
      'draft_or_template'
    )
    expect(() =>
      extract(page(doc + '\nThe App Store and Google Play apps are covered at another URL.'))
    ).toThrow('different_product_edition')
  })
  it('keeps the publisher’s copyright outside main and detects lost legal clauses independently', () => {
    const html =
      '<main><h1>Privacy Policy</h1><p>We do not collect your personal information or transmit data.</p></main><footer>© Publisher</footer>'
    const out = extract(page(html, 'text/html'))
    expect(out.body).toContain('© Publisher')
    expect(compareBlocks(html, true, out.body)).toEqual({ source_blocks: 3, unmatched_blocks: 0 })
    expect(compareBlocks(html, true, out.body.replace('© Publisher', ''))).toMatchObject({
      unmatched_blocks: 1,
    })
    expect(() =>
      extract(
        page(
          '# Welcome\n\nRead our [Privacy Policy](/privacy) to learn how we collect and share your personal data.'
        )
      )
    ).toThrow()
  })
  it.each([
    ['<h1>Terms of Service</h1><p>For your personal information see our privacy policy.</p>', 'text/html'],
    ['<h1>Home</h1><a href="policy">Privacy Policy</a>', 'text/html'],
    ['<html><h1>Privacy Policy</h1><input type="password"></html>', 'text/html'],
    ['%PDF-1.7', 'text/plain'],
    ['Privacy policy', 'text/plain'],
    [doc + 'Authorization: Bearer abc123', 'text/markdown'],
  ])('rejects non-policies, access gates, binary or secrets', (body, mime) =>
    expect(() => extract(page(body, mime))).toThrow()
  )
})

describe('network and discovery boundaries', () => {
  it('normalizes public links and rejects non-public addresses, signed URLs and credentials', () => {
    expect(canonical('HTTPS://Publisher.Example.org:443/about/../p?lang=en&utm_source=m#top')).toBe(
      'https://publisher.example.org/p?lang=en'
    )
    for (const url of [
      'file:///tmp/p',
      'http://127.0.0.1',
      'http://[::ffff:127.0.0.1]/',
      'http://printer.local',
      'http://198.18.0.8',
      'ftp://example.org',
      'https://a:b@example.org',
      'https://example.org/p?token=xx',
      'http://example.org:7987',
    ])
      expect(() => canonical(url)).toThrow()
    expect(publicAddress('192.168.2.1')).toBe(false)
    expect(publicAddress('10.0.0.1')).toBe(false)
    expect(publicAddress('2606:4700:4700::1111')).toBe(true)
  })
  it('follows approved redirects and checks robots before every origin', async () => {
    const end = 'https://other.example.org/end'
    const send = vi.fn(async (u: URL) =>
      allowAll(u)
        ? reply('User-agent: *\nAllow: /', 'text/plain')
        : u.href === base
          ? { ...reply('', undefined, 302), headers: { location: end } }
          : reply(doc)
    )
    await expect(new Network(send, 0).read(base, (s) => [base, end].includes(s))).resolves.toMatchObject({
      url: end,
    })
    expect(send.mock.calls.map(([u]) => u.pathname)).toEqual([
      '/robots.txt',
      '/policies/privacy.md',
      '/robots.txt',
      '/end',
    ])
    await expect(new Network(send, 0).read(base, (s) => s === base)).rejects.toThrow('access_not_reviewed')
  })
  it('stops at robots restrictions, private redirects, size limits and access challenges', async () => {
    const send = vi.fn(async () => reply('User-agent: *\nDisallow: /policies', 'text/plain'))
    await expect(new Network(send, 0).read(base, () => true)).rejects.toThrow('robots_disallowed')
    expect(send).toHaveBeenCalledTimes(1)
    await expect(
      new Network(
        async (u) =>
          allowAll(u)
            ? reply('', undefined, 404)
            : { ...reply('', undefined, 302), headers: { location: 'http://127.0.0.1/' } },
        0
      ).read(base, () => true)
    ).rejects.toThrow('non_public_address')
    await expect(
      new Network(async () => reply('denied', 'text/plain', 403), 0).read(base, () => true)
    ).rejects.toThrow('robots_unavailable')
    await expect(
      new Network(
        async (u) => (allowAll(u) ? reply('', undefined, 404) : reply('x'.repeat(2 * 1024 * 1024 + 1))),
        0
      ).read(base, () => true)
    ).rejects.toThrow('too_large')
  })
  it('retries transient responses, avoids retrying access restrictions', async () => {
    let hits = 0
    const net = new Network(
      async (u) => (allowAll(u) ? reply('', undefined, 404) : reply(doc, undefined, ++hits < 3 ? 503 : 200)),
      0
    )
    await expect(net.read(base, () => true)).resolves.toMatchObject({ status: 200 })
    expect(hits).toBe(3)
    await expect(
      new Network(async (u) => (allowAll(u) ? reply('', undefined, 404) : reply('', undefined, 403)), 0).read(
        base,
        () => true
      )
    ).rejects.toThrow('http_403')
  })
  it('imports CSV/JSONL with nulls, quoting and URL-only records; discovery needs independent approval', async () => {
    const s = await fresh(),
      csv = join(s.root, 'in.csv'),
      json = join(s.root, 'in.jsonl')
    await writeFile(csv, `app_name,privacy_policy_url,app_id\n"One, Two",${base},\n`)
    await writeFile(json, JSON.stringify(base) + '\n')
    expect((await imported(csv))[0]).toMatchObject({
      app_name: 'One, Two',
      app_id: null,
      privacy_policy_url: base,
    })
    expect((await imported(json))[0].platform).toBeNull()
    for (const source of ['apple-search', 'apple-rss', 'third-party'])
      await expect(discover({ source, limit: 10 }, good(), [], '')).rejects.toThrow(
        'discovery_source_not_approved'
      )
    const network = new Network(
      async (u) =>
        allowAll(u)
          ? reply('', undefined, 404)
          : reply(
              JSON.stringify({
                results: [
                  {
                    trackId: 42,
                    trackName: 'Something',
                    sellerUrl: 'https://publisher.example.org/',
                    privacyPolicyUrl: base,
                  },
                ],
              }),
              'application/json'
            ),
      0
    )
    const a = await discover(
      { source: 'apple-search', limit: 1, keyword: 'Something' },
      network,
      [
        {
          source: 'apple-search',
          reviewed_at: '2026-12-01',
          allow_internal_metadata: true,
          evidence: 'https://publisher.example.org/terms',
        },
      ],
      ''
    )
    expect(a[0].privacy_policy_url).toBeNull()
  })
})

describe('durable corpus', () => {
  it('shares a file across apps/URLs, parses front matter, versions updates and reversions, validates hashes', async () => {
    const s = await fresh(),
      other = base + '?language=en'
    for (const [id, url] of [
      ['1', base],
      ['2', base],
      ['3', other],
    ])
      s.add(app(id, url), 'manual')
    s.add(app('1'), 'manual')
    await collect(s, [grant(), grant(other)], good(), options)
    expect(await s.validate()).toMatchObject({
      apps: 3,
      valid_policy_urls: 2,
      markdown_files: 1,
      duplicate_policies: 2,
    })
    const original = await readFile(join(s.root, s.policies[0].file), 'utf8')
    expect(readFront(original).front.content_hash).toBe(hash(doc))
    expect(hash(original)).not.toBe(hash(doc))
    const first = await readFile(join(s.root, 'apps.jsonl'), 'utf8')
    await collect(s, [grant(), grant(other)], good(), options)
    expect(await readFile(join(s.root, 'apps.jsonl'), 'utf8')).toBe(first)
    await collect(s, [grant(), grant(other)], good(doc + 'Contact the author.\n'), options)
    await collect(s, [grant(), grant(other)], good(), options)
    expect(await s.validate()).toMatchObject({ versions: 6, markdown_files: 2 })
    expect(await readFile(join(s.root, s.policies[0].file), 'utf8')).toBe(original)
    await writeFile(join(s.root, s.policies[0].file), original + 'changed')
    await expect(s.validate()).rejects.toThrow('document_mismatch')
  })
  it('checkpoints each URL, resumes after restart, retries failures with fresh permission, and dry runs stay read-only', async () => {
    const s = await fresh(),
      second = base + '?n=2'
    s.add(app('1'), 'manual')
    s.add(app('2', second), 'manual')
    await collect(s, [grant()], good(), { ...options, dryRun: true })
    expect(await readdir(s.root)).toEqual([])
    await collect(s, [grant()], good(), options)
    expect(s.failed[0].reason).toBe('rights_not_reviewed')
    const indexes = ['apps', 'policies', 'failed'].map((name) => join(s.root, name + '.jsonl'))
    const snapshot = () => Promise.all(indexes.map((path) => readFile(path, 'utf8')))
    const firstWrite = await snapshot()
    const loaded = await new Store(s.root).load()
    await loaded.save()
    expect(await snapshot()).toEqual(firstWrite)
    const send = vi.fn(async () => reply(doc))
    await collect(loaded, [], new Network(send, 0), { ...options, resume: true })
    expect(send).not.toHaveBeenCalled()
    await collect(loaded, [grant(second)], good(), { ...options, retry: true })
    expect(await loaded.validate()).toMatchObject({ valid_policy_urls: 2, failed_or_review: 0 })
    loaded.add(app('3'), 'manual')
    await collect(loaded, [grant()], new Network(send, 0), { ...options, resume: true })
    expect(send).not.toHaveBeenCalled()
    expect(loaded.apps[2].policies).toHaveLength(1)
    await writeFile(
      join(s.root, '.pending.json'),
      JSON.stringify({ apps: loaded.apps, policies: loaded.policies, failed: [], document: null })
    )
    await writeFile(join(s.root, 'apps.jsonl'), '')
    expect((await new Store(s.root).load(true)).apps).toHaveLength(3)
    await exclusive(s.root, () => expect(exclusive(s.root, async () => {})).rejects.toThrow('dataset_locked'))
  })
  it('recognizes unsupported PDF without storing its body', async () => {
    const s = await fresh()
    s.add(app('1'), 'manual')
    await collect(s, [grant()], good('%PDF-1.7'), options)
    expect(s.failed[0]).toMatchObject({ status: 'unsupported', reason: 'pdf' })
    expect(s.policies).toHaveLength(0)
  })
  it('requires the reviewed live license before retrieving a corpus document', async () => {
    const s = await fresh()
    s.add(app('1'), 'manual')
    const url = 'https://publisher.example.org/license.txt'
    const send = vi.fn(async (u: URL) =>
      allowAll(u) ? reply('', undefined, 404) : reply('a revised license')
    )
    await collect(
      s,
      [{ ...grant(), license_check: { url, sha256: hash('previous license') } }],
      new Network(send, 0),
      options
    )
    expect(s.failed[0].reason).toBe('license_changed')
    expect(send.mock.calls.some(([u]) => u.href === base)).toBe(false)
  })
  it('links an existing policy at import and updates all associated apps on a filtered refresh', async () => {
    const s = await fresh()
    s.add(app('1'), 'catalog')
    await collect(s, [grant()], good(), options)
    const second = s.add(app('2'), 'manual')
    expect(second.policies).toHaveLength(1)
    await collect(s, [grant()], good(doc + '\nNew retention clause.\n'), { ...options, source: 'catalog' })
    expect(second.policies.map((p) => p.version)).toEqual([1, 2])
    expect(await s.validate()).toMatchObject({ apps: 2, versions: 2, duplicate_policies: 1 })
  })
})

// Enable only on machines with Chrome. The production renderer uses the guarded
// transport for every resource, including this completely local fixture.
it.skipIf(!process.env.COLLECTOR_TEST_BROWSER)(
  'renders an explicitly reviewed dynamic page through the guarded transport',
  async () => {
    const s = await fresh()
    s.add(app('1'), 'manual')
    const dynamic =
      '<html lang="en"><body><main></main><script>document.querySelector("main").innerHTML="<h1>Privacy Policy</h1><p>We do not collect personal information or share device data. All information stays on your device at all times.</p>"</script></body></html>'
    const n = new Network(
      async (u) => (allowAll(u) ? reply('', undefined, 404) : reply(dynamic, 'text/html')),
      0
    )
    await collect(s, [{ ...grant(), browser_assets: [] }], n, { ...options, browser: true })
    expect(s.failed).toEqual([])
    expect((await s.validate()).markdown_files).toBe(1)
    expect(await compareSources(s, [{ ...grant(), browser_assets: [] }], n, 1, true)).toMatchObject({
      checked: 1,
      matched: 1,
    })
  }
)
