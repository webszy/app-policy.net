// Dev-only test. Intercept the data adapter in this browser context, before navigating
// from the home page. SSR and other clients continue using the unmodified service.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = new URL(process.argv[2])
assert.ok(['127.0.0.1', 'localhost'].includes(origin.hostname))
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const issues = []
  page.on('pageerror', error => issues.push(error.message))
  await page.route('**/_nuxt/services/explore.ts*', async route => {
    const source = await route.fetch()
    const signature = 'async function listExploreApps() {'
    const body = await source.text()
    assert.ok(body.includes(signature))
    await route.fulfill({ response: source, body: body.replace(signature, `${signature}
      if (window.directoryFixture === 'slow-error') {
        await new Promise(resolve => window.finishDirectoryRequest = resolve)
        throw new Error('Isolated directory test')
      }
      if (window.directoryFixture === 'category-pages') {
        const travel = summary(samples[0]);
        return [...Array.from({ length: 8 }, (_, i) => ({ ...travel, slug: 'test-' + i, name: 'Travel Example ' + i })), summary(samples[1])];
      }
      if (window.directoryFixture === 'empty') return []
      if (window.directoryFixture === 'sparse') {
        const app = summary(samples[0]);
        return [{ ...app, name: 'LongAppName'.repeat(12), developer: 'Developer'.repeat(25), icon: undefined, documentTypes: [] },
          { ...app, slug: 'image-test', name: 'Image test', icon: undefined, iconUrl: location.origin + '/fixture-icon' }];
      }
    `) })
  })
  await page.route('**/fixture-icon', route => route.fulfill({ status: 404, body: '' }))
  await page.goto(origin.href)
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__?.$nuxt.isHydrating === false)
  await page.evaluate(() => { window.directoryFixture = 'slow-error' })
  await page.locator('.landing-hero').getByRole('link', { name: 'Explore app policies' }).click()
  await page.locator('.directory-skeleton').first().waitFor()
  await page.evaluate(() => window.finishDirectoryRequest())
  await page.getByRole('heading', { name: 'Unable to load apps.' }).waitFor()
  await page.evaluate(() => { window.directoryFixture = 'empty' })
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.getByRole('heading', { name: 'No apps available yet.' }).waitFor()
  assert.equal(await page.getByRole('navigation', { name: 'Directory pagination' }).count(), 0)
  await page.evaluate(() => { window.directoryFixture = 'sparse' })
  await page.getByLabel('Sort by').selectOption('name-desc')
  await page.getByRole('heading', { name: 'Image test' }).waitFor()
  for (const view of ['List view', 'Grid view']) {
    await page.getByRole('button', { name: view }).click()
    assert.deepEqual(await page.locator('.directory-entry .app-icon').allTextContents(), ['L', 'I'])
    assert.equal(await page.locator('.directory-entry').first().locator('.document-tags a').count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.goto(new URL('/explore?category=Travel', origin).href)
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__?.$nuxt.isHydrating === false)
  await page.evaluate(() => { window.directoryFixture = 'category-pages' })
  await page.getByRole('link', { name: 'Browse the Travel category →' }).click()
  await page.getByText('8 apps found', { exact: false }).waitFor()
  await page.getByRole('link', { name: 'Next →' }).click()
  await page.getByText('Showing 7–8 of 8 apps').waitFor()
  assert.equal(new URL(page.url()).pathname, '/explore/category/travel')
  assert.deepEqual(await page.locator('.directory-entry h3').allTextContents(), ['Travel Example 6', 'Travel Example 7'])
  assert.deepEqual(issues, [])
  console.log('PASS · delayed load, error, Retry, empty dataset, long metadata, missing documents and unavailable icons.')
}
finally { await browser.close() }
