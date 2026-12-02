import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { getPlatformProxy } from 'wrangler'
import { users } from '../server/db/schema.ts'
import { ensureAccount } from '../server/services/account.ts'
import { createApp, deleteApp, getApp, listApps, renameApp } from '../server/services/apps.ts'
import { appInput } from '../shared/schemas/app.ts'

test('app names are trimmed, bounded by Unicode code points and strictly allowlisted', () => {
  assert.equal(appInput.parse({ name: '  旅行 🌱  ' }).name, '旅行 🌱')
  assert.ok(appInput.safeParse({ name: '🌱'.repeat(100) }).success)
  for (const name of ['', '   ', '🌱'.repeat(101), 1, null]) assert.ok(!appInput.safeParse({ name }).success)
  for (const key of ['id', 'user_id', 'userId', 'ownerId', 'publicId', 'public_id', 'app_limit', 'appLimit', 'created_at', 'role']) {
    assert.ok(!appInput.safeParse({ name: 'App', [key]: 'x' }).success)
  }
})

test('real D1 writes enforce quotas and ownership throughout the app lifecycle', async (t) => {
  const platform = await getPlatformProxy({ configPath: 'wrangler.jsonc', persist: false, remoteBindings: false })
  t.after(() => platform.dispose())
  const binding = platform.env.DB
  const directory = new URL('../drizzle/migrations/', import.meta.url)
  for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    const source = await readFile(new URL(file, directory), 'utf8')
    await binding.batch(source.split('--> statement-breakpoint').map(s => binding.prepare(s.trim())))
  }
  const db = drizzle(binding)
  for (const owner of ['normal', 'designated']) await ensureAccount(db, owner)
  await db.update(users).set({ appLimit: 20 }).where(eq(users.id, 'designated'))
  for (const [owner, limit] of [['normal', 1], ['designated', 20]]) {
    assert.deepEqual((await listApps(db, owner)).quota, { used: 0, limit, remaining: limit, canCreate: true })
    const results = await Promise.allSettled(Array.from({ length: limit + 8 }, () => createApp(db, owner, '旅行 🌱')))
    assert.equal(results.filter(r => r.status === 'fulfilled').length, limit)
    for (const result of results.filter(r => r.status === 'rejected')) assert.equal(result.reason.code, 'APP_LIMIT_REACHED')
    const list = await listApps(db, owner)
    assert.equal(list.apps.length, limit)
    assert.equal(new Set(list.apps.map(app => app.publicId)).size, limit)
    assert.deepEqual(list.quota, { used: limit, limit, remaining: 0, canCreate: false })
    await assert.rejects(createApp(db, owner, 'extra'), { code: 'APP_LIMIT_REACHED' })
  }
  const [a] = (await listApps(db, 'normal')).apps
  const [b] = (await listApps(db, 'designated')).apps
  for (const [owner, other] of [['normal', b], ['designated', a]]) {
    assert.ok(!(await listApps(db, owner)).apps.some(app => app.id === other.id))
    for (const action of [getApp, renameApp, deleteApp]) {
      await assert.rejects(action(db, owner, other.id, 'Other'), { code: 'APP_NOT_FOUND' })
    }
  }
  const renamed = await renameApp(db, 'normal', a.id, "Daisy's 🌱")
  assert.equal(renamed.publicId, a.publicId)
  assert.deepEqual(await getApp(db, 'normal', a.id), renamed)
  assert.equal(renamed.name, "Daisy's 🌱")
  await deleteApp(db, 'normal', a.id)
  assert.equal((await listApps(db, 'normal')).quota.remaining, 1)
  assert.notEqual((await createApp(db, 'normal', 'Again')).publicId, a.publicId)
  await db.update(users).set({ appLimit: 1 }).where(eq(users.id, 'designated'))
  assert.deepEqual((await listApps(db, 'designated')).quota, { used: 20, limit: 1, remaining: 0, canCreate: false })
  await assert.rejects(createApp(db, 'designated', 'over'), { code: 'APP_LIMIT_REACHED' })
})
