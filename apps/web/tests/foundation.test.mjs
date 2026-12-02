import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { getPlatformProxy } from 'wrangler'
import { apps, users } from '../server/db/schema.ts'
import { ensureAccount } from '../server/services/account.ts'
import { dashboardTarget } from '../shared/utils/dashboard-target.ts'

test('post-auth navigation allows local dashboard destinations', () => {
  assert.equal(dashboardTarget('/dashboard?view=list#apps'), '/dashboard?view=list#apps')
  for (const value of [null, ['url'], 'https://example.org', '//example.org', '/dashboard/../sign-in', '/dashboard\\elsewhere']) {
    assert.equal(dashboardTarget(value), '/dashboard')
  }
})

test('isolated D1 migrations, Drizzle account initialization and app constraints', async (t) => {
  const platform = await getPlatformProxy({ configPath: 'wrangler.jsonc', persist: false, remoteBindings: false })
  t.after(() => platform.dispose())
  const binding = platform.env.DB
  const directory = new URL('../drizzle/migrations/', import.meta.url)
  for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    const sql = await readFile(new URL(file, directory), 'utf8')
    await binding.batch(sql.split('--> statement-breakpoint').map(statement => binding.prepare(statement.trim())))
  }
  const db = drizzle(binding)
  await Promise.all([ensureAccount(db, 'test-a'), ensureAccount(db, 'test-a')])
  assert.equal(await db.$count(users), 1)
  assert.equal((await ensureAccount(db, 'test-a')).appLimit, 1)
  await db.update(users).set({ appLimit: 20 }).where(eq(users.id, 'test-a'))
  assert.equal((await ensureAccount(db, 'test-a')).appLimit, 20)
  assert.equal((await ensureAccount(db, 'test-b')).appLimit, 1)
  const [app] = await db.insert(apps).values({ userId: 'test-b', name: 'Example' }).returning()
  assert.notEqual(app.id, app.publicId)
  await db.update(apps).set({ name: 'Renamed' }).where(eq(apps.id, app.id))
  assert.equal((await db.select().from(apps).where(eq(apps.id, app.id)).get()).publicId, app.publicId)
  await assert.rejects(db.insert(apps).values({ userId: 'test-b', publicId: app.publicId, name: 'Duplicate' }).run())
  await assert.rejects(db.insert(apps).values({ userId: 'absent', name: 'Missing owner' }).run())
})
