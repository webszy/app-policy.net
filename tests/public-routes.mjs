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
