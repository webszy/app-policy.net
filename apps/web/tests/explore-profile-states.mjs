// An isolated Nuxt copy exercises SSR and client navigation with sparse source records.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { checkReaderStates } from './explore-reader-states.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = await mkdtemp(join(tmpdir(), 'app-policy-profile-'))
let server, browser
try {
  for (const name of ['app', 'server', 'shared', 'public', 'wrangler.jsonc', 'nuxt.config.ts', 'tsconfig.json', 'package.json']) {
    await cp(join(root, name), join(scratch, name), { recursive: true })
  }
  await symlink(join(root, 'node_modules'), join(scratch, 'node_modules'), 'dir')
  const adapter = join(scratch, 'app/services/explore.ts')
  const original = await readFile(adapter, 'utf8')
  await writeFile(adapter, original.replace('export async function getExploreApp(', 'async function sampleApp(').replace('export async function getExploreDocument(', 'async function sampleDocument(') + `
let failNextReaderRequest = true
export async function getExploreApp(slug: string) {
  const app = await sampleApp(slug)
  if (!app) return null
  if (slug === 'orbit-spool') {
    if (import.meta.server && failNextReaderRequest) {
      failNextReaderRequest = false
      throw new Error('Internal fixture detail')
    }
    return app
  }
  if (slug === 'fold-atlas') {
    if (import.meta.server) throw new Error('Fixture read failure')
    if (!window.profileRetry) {
      await new Promise(resolve => { window.releaseProfile = resolve })
      throw new Error('Fixture delayed failure')
    }
    return { ...app, documents: [] }
  }
  const doc = app.documents[0]
  if (slug === 'margin-grove') return { ...app, isExample: false, documents: [{ ...doc, representation: 'summary' }, { ...app.documents[1], contentAvailable: false, sourceUrl: 'https://example.org/terms', storeRegion: 'CN', effectiveDate: '2025-02-01', collectedAt: '2026-01-22' }] }
  if (slug === 'reed-ledger') return { ...app, documents: [{ ...doc, contentAvailable: false, collectionStatus: 'not-collected' }] }
  if (slug === 'trellis-type') return { ...app, documents: [{ ...doc, contentAvailable: false }] }
  if (slug === 'tide-thimble') return app
  const us = { ...doc, id: 'source-us', language: 'English', storeRegion: 'US', sourceUrl: 'https://example.org/us' }
  const cn = { ...doc, contentAvailable: false, id: 'source-cn', language: 'Chinese', storeRegion: 'CN', sourceUrl: 'https://example.org/cn' }
  return { ...app, icon: undefined, name: 'LongName'.repeat(16), developer: 'Developer'.repeat(16),
    appStoreId: '123456', identifier: 'example.fixture', developerWebsite: 'https://example.org/',
    storeUrl: 'javascript:invalid', documents: slug === 'kiln-pocket' ? [] : [us, cn,
      { ...doc, id: 'pending', contentAvailable: false, collectionStatus: 'not-collected' },
      { ...doc, id: 'unknown', contentAvailable: false, sourceUrl: 'https://user:pass@example.org/' }] }
}
export async function getExploreDocument(slug: string, type: ExploreDocumentType) {
  if (slug === 'reed-ledger' || (slug === 'margin-grove' && type === 'terms-of-service')) throw new Error('Restricted body requested')
  const entry = await sampleDocument(slug, type)
  if (!entry) return null
  if (slug === 'tide-thimble') entry.doc.markdown = 'One paragraph without headings.'
  if (slug === 'margin-grove') {
    const section = '## 数据 Practices\\n\\n' + 'A mixed-language paragraph 数据. '.repeat(30)
    const row = '| ' + 'Column | '.repeat(40)
    const table = [row, '|' + '---|'.repeat(40), row].join('\\n')
    entry.doc.markdown = [table, 'https://example.org/' + 'a'.repeat(600), '- One\\n  - Two', ...Array(140).fill(section)].join('\\n\\n')
  }
  return entry
}
`)
  server = spawn(join(root, 'node_modules/.bin/nuxt'), ['dev', '--host', '127.0.0.1', '--port', '0'], {
    cwd: scratch, env: { ...process.env, NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '', NUXT_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { output += chunk })
  for (let i = 0; i < 200 && !output.match(/Local:\s+http:\/\/127\.0\.0\.1:\d+/) && server.exitCode === null; i++) await delay(100)
  const base = output.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1]
  assert.ok(base, output)
  for (let i = 0; i < 100; i++) {
    const ready = await fetch(`${base}/api/health`)
    if (ready.ok && (await ready.text()).includes('app-policy')) break
    await delay(200)
  }
  const failed = await fetch(`${base}/explore/fold-atlas`)
  assert.equal(failed.status, 500, output)
  assert.match(await failed.text(), /Unable to load this app/)
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const heading = name => page.getByRole('heading', { name, exact: true })
  assert.equal((await page.goto(`${base}/explore/kiln-pocket`)).status(), 200)
  await heading('No documents available yet.').waitFor()
  assert.match(await page.title(), / Legal Documents \| app-policy$/)
  assert.equal((await page.goto(`${base}/explore/meter-finch`)).status(), 200)
  assert.deepEqual(await page.locator('.profile-status').allTextContents(), ['Source only', 'Source only', 'Not collected', 'Unavailable'])
  assert.equal(await page.locator('.profile-document a[href^="/explore/"]').count(), 0)
  assert.equal(await page.locator('.profile-header .app-icon').textContent(), 'L')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(await page.locator('#official-sources a').allTextContents(), ['Developer website ↗', 'Original Privacy Policy · US · English ↗', 'Original Privacy Policy · CN · Chinese ↗'])
  assert.deepEqual(await page.locator('.profile-document a').evaluateAll(links => links.map(a => [a.href, a.target, a.rel])), [
    ['https://example.org/us', '_blank', 'noopener noreferrer'], ['https://example.org/cn', '_blank', 'noopener noreferrer'],
  ])
  assert.equal(await page.getByText('123456', { exact: true }).count(), 1)
  await page.goto(`${base}/explore`)
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__?.$nuxt.isHydrating === false)
  await page.getByRole('link', { name: 'Fold Atlas', exact: true }).click()
  await page.getByRole('status', { name: 'Loading app profile' }).waitFor()
  await page.evaluate(() => window.releaseProfile())
  await heading('Unable to load this app.').waitFor()
  await page.evaluate(() => { window.profileRetry = true })
  await page.getByRole('button', { name: 'Retry' }).click()
  await heading('Fold Atlas').waitFor()
  await heading('No documents available yet.').waitFor()
  await page.waitForFunction(() => document.title === 'Fold Atlas Legal Documents | app-policy')
  await checkReaderStates(page, base)
  console.log('PASS · SSR 200/500, sparse profile, empty documents, regional sources, ambiguous readers, long names, fallback icon, delayed load and retry.')
}
finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve))
    server.kill('SIGTERM')
    await stopped
  }
  await rm(scratch, { recursive: true, force: true })
}
