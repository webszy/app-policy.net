// Run against a locally started development server or built Worker, without cookies.
import assert from 'node:assert/strict'
const origin = new URL(process.argv[2])
assert.ok(['127.0.0.1', 'localhost'].includes(origin.hostname))
for (const path of ['/', '/sign-in', '/sign-up']) {
  const response = await fetch(new URL(path, origin))
  assert.equal(response.status, 200, path)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/, path)
}
const dashboard = await fetch(new URL('/dashboard?view=list', origin), { redirect: 'manual' })
assert.ok([302, 307].includes(dashboard.status), `Dashboard ${dashboard.status}`)
const login = new URL(dashboard.headers.get('location'), origin)
assert.equal(login.origin, origin.origin)
assert.equal(login.pathname, '/sign-in')
assert.equal(login.searchParams.get('returnTo'), '/dashboard?view=list')
const account = await fetch(new URL('/api/account', origin))
assert.equal(account.status, 401)
assert.deepEqual(await account.json(), { error: 'UNAUTHENTICATED' })
assert.match(account.headers.get('cache-control') ?? '', /no-store/)
const health = await fetch(new URL('/api/health', origin))
assert.deepEqual(await health.json(), { status: 'ok', service: 'app-policy' })
console.log('Public pages, dashboard redirect, private API, no-store and health passed.')
for (const [method, path] of [['GET', '/api/apps'], ['POST', '/api/apps'], ['GET', '/api/apps/absent'], ['PATCH', '/api/apps/absent'], ['DELETE', '/api/apps/absent']]) {
  const response = await fetch(new URL(path, origin), { method })
  assert.equal(response.status, 401, `${method} ${path}`)
  assert.deepEqual(await response.json(), { error: 'UNAUTHENTICATED' })
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
}
console.log('All five App API routes reject anonymous requests.')
const appId = '11111111-1111-4111-8111-111111111111'
const docId = '22222222-2222-4222-8222-222222222222'
const collection = `/api/apps/${appId}/documents`
for (const [method, suffix] of [['GET', ''], ['POST', ''], ['GET', `/${docId}`], ['PATCH', `/${docId}`], ['DELETE', `/${docId}`], ['GET', `/${docId}/draft`], ['PUT', `/${docId}/draft`]]) {
  const res = await fetch(new URL(collection + suffix, origin), { method })
  assert.equal(res.status, 401)
  assert.match(res.headers.get('cache-control') ?? '', /private, no-store/)
}
const editorRoute = `/dashboard/apps/${appId}/documents/${docId}`
const redirect = await fetch(new URL(editorRoute, origin), { redirect: 'manual' })
assert.equal(new URL(redirect.headers.get('location'), origin).searchParams.get('returnTo'), editorRoute)
console.log('All seven document APIs require authentication. Editor sign-in preserves its destination.')

const core = [
  ['/', 'Privacy policies.', false],
  ['/explore', 'Explore app policies', true],
  ['/explore/fold-atlas', 'Fold Atlas', true],
  ['/explore/fold-atlas/privacy-policy', 'Privacy Policy', true],
  ['/explore/fold-atlas/terms-of-service', 'Terms of Service', true],
  ['/host', 'Privacy policy hosting', false],
]
const otherPages = [
  ['/clauses', 'Understand the building blocks', true], ['/analyze', 'Understand your app', true],
  ['/explore/category/travel', 'Travel App Policies', true], ['/explore/category/finance', 'Finance App Policies', true],
  ['/about', 'Legal documents for app developers.', false], ['/support', 'How can we help?', false], ['/privacy', 'Site privacy notice', true],
  ['/terms', 'Site terms of service', true], ['/changelog', 'Changelog', true],
  ['/sign-in', 'Sign in', true], ['/sign-up', 'Create an account', true],
]
for (const [path, heading, noindex] of [...core, ...otherPages]) {
  const response = await fetch(new URL(path, origin))
  assert.equal(response.status, 200, path)
  const html = await response.text()
  const h1 = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi)
  assert.equal(h1?.length, 1, path)
  assert.ok(h1[0].includes(heading), path)
  assert.ok(html.includes('aria-label="Breadcrumb"'), path)
  assert.ok(html.includes(`href="https://app-policy.net${path}"`), path)
  for (const key of ['name="description"', 'property="og:title"', 'property="og:url"', 'name="twitter:card"']) assert.ok(html.includes(key), `${path} ${key}`)
  assert.equal(/<meta\b[^>]*name="robots"[^>]*noindex/i.test(html), noindex, path)
}
for (const [path, expected] of [['/about', true], ['/support', true], ['/host', true], ['/explore/category/travel?q=fold', false], ['/explore/fold-atlas', false]]) {
  const html = await (await fetch(new URL(path, origin))).text()
  const script = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)
  assert.equal(Boolean(script), expected, path)
  if (script) assert.deepEqual(JSON.parse(script[1]).itemListElement.map(item => item.item), ['https://app-policy.net/', `https://app-policy.net${path}`])
}
const robots = await (await fetch(new URL('/robots.txt', origin))).text()
assert.match(robots, /^Sitemap: https:\/\/app-policy\.net\/sitemap\.xml$/m)
assert.doesNotMatch(robots, /^Disallow:\s*\//m)
const privacyOnly = await (await fetch(new URL('/explore/meter-finch', origin))).text()
assert.match(privacyOnly, /<title>Meter Finch Legal Documents \| app-policy<\/title>/)
assert.doesNotMatch(privacyOnly, /href="\/explore\/meter-finch\/terms-of-service"/)
for (const [slug, title] of [['fold-atlas', 'Fold Atlas Legal Documents'], ['orbit-spool', 'Orbit Spool Legal Documents']]) {
  const html = await (await fetch(new URL(`/explore/${slug}`, origin))).text()
  assert.ok(html.includes(`<title>${title} | app-policy</title>`))
}
const entries = new Set()
for (const path of ['/explore', '/explore?page=2']) {
  const html = await (await fetch(new URL(path, origin))).text()
  for (const match of html.matchAll(/href="(\/explore\/[a-z0-9-]+)"/g)) entries.add(match[1])
}
assert.equal(entries.size, 8)
for (const path of entries) {
  const overview = await fetch(new URL(path, origin))
  assert.equal(overview.status, 200, path)
  const html = await overview.text()
  for (const type of ['privacy-policy', 'terms-of-service']) {
    const doc = `${path}/${type}`
    const available = html.includes(`href="${doc}"`)
    assert.equal((await fetch(new URL(doc, origin))).status, available ? 200 : 404, doc)
  }
}
const sparseApp = await (await fetch(new URL('/explore/kiln-pocket', origin))).text()
for (const field of ['Category', 'Store regions', 'Bundle ID']) assert.ok(!sparseApp.includes(`<dt>${field}</dt>`), field)
for (const path of [
  '/explore/missing-app', '/explore/missing-app/privacy-policy', '/explore/fold-atlas/unknown',
  '/explore/meter-finch/terms-of-service', '/explore/orbit-spool/privacy-policy',
  '/pricing', '/clauses/absent', '/explore/category/absent',
]) {
  const res = await fetch(new URL(path, origin), { redirect: 'manual', headers: { accept: 'text/html' } })
  assert.equal(res.status, 404, path)
  const html = await res.text()
  assert.match(html, /<meta[^>]*name="robots"[^>]*noindex/, path)
}
const map = await fetch(new URL('/sitemap.xml', origin))
assert.equal(map.status, 200)
assert.deepEqual([...((await map.text()).matchAll(/<loc>https:\/\/app-policy\.net([^<]*)<\/loc>/g))].map(match => match[1]), ['/', '/host', '/about', '/support'])
assert.match(dashboard.headers.get('x-robots-tag') ?? '', /noindex/)
assert.match(redirect.headers.get('x-robots-tag') ?? '', /noindex/)
console.log('Public content, categories, eight app profiles, readers, error statuses, breadcrumb metadata, sitemap and robots passed.')
