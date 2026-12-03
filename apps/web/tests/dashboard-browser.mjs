// Browser integration against a disposable copy of the application and local D1.
// Only this copy receives a fixed server-side test identity. Never load it in Nuxt config.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { checkDocuments, checkContract } from './document-browser.mjs'
import { chromium } from 'playwright-core'

const directory = await mkdtemp(join(tmpdir(), 'app-policy-ui-'))
const env = { ...process.env, NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '', NUXT_CLERK_SECRET_KEY: '', WRANGLER_SEND_METRICS: 'false', NUXT_TELEMETRY_DISABLED: '1' }
const cli = name => resolve('node_modules/.bin', name)
let server, browser
let output = ''
try {
  for (const file of ['app', 'server', 'shared', 'drizzle', 'public', 'nuxt.config.ts', 'wrangler.jsonc', 'package.json', 'tsconfig.json']) {
    await cp(file, join(directory, file), { recursive: true })
  }
  await cp('tests/editor-contract.vue.fixture', join(directory, 'app/pages/editor-contract.vue'))
  await symlink(resolve('node_modules'), join(directory, 'node_modules'), 'dir')
  await mkdir(join(directory, 'server/middleware'), { recursive: true })
  await writeFile(join(directory, 'server/middleware/test-owner.js'), `export default defineEventHandler(event => { if (getCookie(event, 'fixture') === 'active') event.context.auth = () => ({ userId: 'browser-test-owner' }) })\n`)
  execFileSync(cli('wrangler'), ['d1', 'migrations', 'apply', 'DB', '--local'], { cwd: directory, env, stdio: 'pipe' })
  const dev = process.env.APP_POLICY_UI_DEV === '1'
  if (!dev) execFileSync(cli('nuxt'), ['build'], { cwd: directory, env, stdio: 'pipe' })
  server = dev
    ? spawn(cli('nuxt'), ['dev', '--host', '127.0.0.1', '--port', '0'], { cwd: directory, env, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(cli('wrangler'), ['dev', '--local', '--ip', '127.0.0.1', '--port', '0'], { cwd: directory, env, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { output += chunk })
  let origin
  for (let i = 0; i < 200 && server.exitCode === null; i++) {
    origin = output.match(/(?:Ready on |Local:\s+)(http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    if (origin) break
    await delay(100)
  }
  assert.ok(origin, output)
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 1152, height: 800 } })
  const page = await context.newPage()
  await page.context().addCookies([{ name: 'fixture', value: 'active', url: origin, httpOnly: true }])
  page.setDefaultTimeout(12000)
  await checkContract(page, origin)
  const button = name => page.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  const json = { 'Content-Type': 'application/json', Origin: origin }
  const badRequest = await page.request.post(`${origin}/api/apps`, { headers: json, data: { name: 'x', publicId: 'client' } })
  assert.equal(badRequest.status(), 400)
  const crossSite = await page.request.post(`${origin}/api/apps`, { headers: { ...json, Origin: 'https://other.invalid' }, data: { name: 'x' } })
  assert.equal(crossSite.status(), 403)
  const hydrated = () => page.waitForFunction(() => Boolean(document.querySelector('#__nuxt')?.__vue_app__))
  await page.goto(`${origin}/dashboard`)
  await hydrated()
  await page.getByRole('heading', { name: 'Create your first app' }).waitFor()
  await button('Create App').click()
  await modal.getByLabel('App Name').fill('  Daisy 🌱  ')
  await modal.getByRole('button', { name: 'Create App' }).click()
  await page.waitForURL('**/dashboard/apps/*')
  const detail = page.url()
  await page.getByRole('heading', { name: 'No documents yet' }).waitFor()
  await checkDocuments(page, detail)
  await button('Settings').click()
  const publicId = await page.getByLabel('Public ID').inputValue()
  await button('Rename App').click()
  await modal.getByLabel('App Name').fill('Daisy Notes')
  await modal.getByRole('button', { name: 'Save Changes' }).click()
  await page.getByRole('heading', { name: 'Daisy Notes', exact: true }).waitFor()
  assert.equal(await page.getByLabel('Public ID').inputValue(), publicId)
  await page.getByRole('link', { name: 'My Apps', exact: true }).click()
  await page.getByText('1 of 1 apps used').waitFor()
  assert.ok(await button('Create App').isDisabled())
  await page.reload()
  await hydrated()
  await page.getByRole('heading', { name: 'Daisy Notes' }).waitFor()
  await page.setViewportSize({ width: 375, height: 740 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', { name: 'Open App: Daisy Notes' }).click()
  await button('Settings').click()
  await button('Delete App').click()
  assert.ok(await modal.getByRole('button', { name: 'Delete App' }).isDisabled())
  await modal.getByRole('textbox').fill('Daisy Notes')
  await modal.getByRole('textbox').press('Enter')
  await page.getByRole('heading', { name: 'Create your first app' }).waitFor()
  await page.getByText('0 of 1 apps used').waitFor()
  await page.goto(detail)
  await page.getByText('This app could not be found.').waitFor()
  await page.goto(origin)
  await hydrated()
  let resumeList
  const releaseList = new Promise(resolve => { resumeList = resolve })
  await page.route('**/api/apps', async route => {
    await releaseList
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'APP_UNAVAILABLE' }) })
  }, { times: 1 })
  await page.getByRole('banner').getByRole('link', { name: 'Get Started' }).click()
  try { await page.getByText('Loading apps…').waitFor({ state: 'attached' }) }
  finally { resumeList() }
  await page.getByRole('alert').waitFor()
  await button('Try again').click()
  await page.getByRole('heading', { name: 'Create your first app' }).waitFor()
  await page.context().clearCookies()
  assert.equal((await page.request.get(`${origin}/api/apps`)).status(), 401)
  await page.goto(detail)
  assert.equal(new URL(page.url()).pathname, '/sign-in')
  assert.equal(new URL(page.url()).searchParams.get('returnTo'), new URL(detail).pathname)
  console.log(`PASS · isolated browser + ${dev ? 'Nuxt dev' : 'workerd'}/D1 · strict input, origin check, empty, create, detail, settings, rename, quota, persistence, mobile, delete confirmation and not found`)
}
finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve))
    server.kill('SIGTERM')
    await stopped
  }
  await rm(directory, { recursive: true, force: true })
}
