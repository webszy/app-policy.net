import assert from 'node:assert/strict'

// Called with the disposable Nuxt data adapter from explore-profile-states.mjs.
export async function checkReaderStates(page, base) {
  const prefix = `${base}/explore/margin-grove/`
  const sourceUrl = 'https://example.org/terms'
  const only = await page.goto(`${prefix}terms-of-service`)
  assert.equal(only.status(), 200)
  await page.getByRole('heading', { name: 'Read the original document' }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'View original ↗' }).getAttribute('href'), sourceUrl)
  assert.equal(await page.locator('.legal-prose').count(), 0)
  assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/)
  assert.deepEqual(await page.locator('.document-meta dd').allTextContents(), ['Margin Grove', 'English', 'CN', '2026-01-22', '2025-02-01'])
  assert.equal((await page.goto(`${base}/explore/reed-ledger/privacy-policy`)).status(), 200)
  await page.getByRole('heading', { name: 'Document not collected yet' }).waitFor()
  assert.equal((await page.request.get(`${base}/explore/trellis-type/privacy-policy`)).status(), 404)
  assert.equal((await page.request.get(`${base}/explore/meter-finch/privacy-policy`)).status(), 404)
  assert.equal((await page.request.get(`${base}/explore/fold-atlas/privacy-policy`)).status(), 500)
  assert.equal((await page.goto(`${base}/explore/orbit-spool/terms-of-service`)).status(), 500)
  await page.getByRole('heading', { name: 'Something went wrong.' }).waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /Internal fixture detail|stack trace/i)
  assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/)
  const [reloaded] = await Promise.all([page.waitForResponse(res => res.request().isNavigationRequest()), page.getByRole('link', { name: 'Retry' }).click()])
  assert.equal(reloaded.status(), 200, await page.locator('body').innerText())
  await page.getByRole('heading', { name: 'Terms of Service', exact: true }).waitFor()
  await page.goto(`${base}/explore/tide-thimble/privacy-policy`)
  assert.equal(await page.locator('.legal-prose p').textContent(), 'One paragraph without headings.')
  assert.equal(await page.getByRole('button', { name: 'On this page' }).count(), 0)

  const target = 'section-数据-practices-70'
  const url = `${prefix}privacy-policy#${encodeURIComponent(target)}`
  await page.goto(url)
  await page.reload()
  await page.waitForFunction(id => {
    const y = document.getElementById(id).getBoundingClientRect().top
    return y >= document.querySelector('.site-header').getBoundingClientRect().bottom && y < 150
  }, target)
  await page.getByText('Document summary', { exact: true }).waitFor()
  assert.equal(await page.locator('.legal-prose h2').count(), 140)
  assert.ok(await page.locator('.legal-prose table').evaluate(el => el.scrollWidth > el.clientWidth))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('button', { name: 'Documents', exact: true }).click()
  assert.equal(await page.locator('dialog a[target=_blank]').getAttribute('href'), sourceUrl)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })
  const history = await page.evaluate(() => window.history.length)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForFunction(() => document.querySelector('.policy-toc [aria-current=location]')?.hash.endsWith('140'))
  assert.equal(await page.evaluate(() => window.history.length), history)
  assert.equal(decodeURIComponent(new URL(page.url()).hash), `#${target}`)
  console.log('PASS · source only, withheld text, missing/ambiguous records, error status, sparse metadata, heading-free body, long multilingual text, wide table and scroll tracking.')
}
