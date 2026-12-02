import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { getPlatformProxy } from 'wrangler'
import { ensureAccount } from '../server/services/account.ts'
import { createApp, deleteApp } from '../server/services/apps.ts'
import { createDocument, deleteDocument, getDocument, getDraft, listDocuments, updateDocument, writeDraft } from '../server/services/documents.ts'
import { saveDraft, draftByteLimit } from '../shared/schemas/document.ts'
import { renderMarkdown } from '../shared/utils/markdown.ts'

test('safe Markdown output and draft byte boundaries', () => {
  assert.match(renderMarkdown('## Terms\n\n[Read](https://example.org/)'), /<h2>Terms<\/h2>/)
  assert.match(renderMarkdown('<iframe>'), /&lt;iframe&gt;/)
  assert.doesNotMatch(renderMarkdown('![Alt](https://example.org/i)\n\n[bad](javascript:bad)\n\n[bad](data:text/html,x)'), /<(?:img|a)\b/)
  assert.ok(saveDraft.safeParse({ revision: 0, content: '🌱'.repeat(draftByteLimit / 4) }).success)
  assert.ok(!saveDraft.safeParse({ revision: 0, content: '🌱'.repeat(draftByteLimit / 4) + 'a' }).success)
})

test('only editor implementations import the editor vendor', async () => {
  for (const dir of ['app', 'shared', 'server']) {
    for (const path of await readdir(dir, { recursive: true })) {
      if (!/\.(vue|ts)$/.test(path) || path.startsWith('components/editor/implementations/')) continue
      assert.doesNotMatch(await readFile(join(dir, path), 'utf8'), /from ['"](?:@milkdown\/|prosemirror-)/, path)
    }
  }
})

test('D1 documents are atomic, scoped and revision checked', async (t) => {
  const platform = await getPlatformProxy({ configPath: 'wrangler.jsonc', persist: false, remoteBindings: false })
  t.after(() => platform.dispose())
  const binding = platform.env.DB
  const dir = 'drizzle/migrations'
  for (const file of (await readdir(dir)).filter(name => name.endsWith('.sql')).sort()) {
    const migration = await readFile(join(dir, file), 'utf8')
    await binding.batch(migration.split('--> statement-breakpoint').map(statement => binding.prepare(statement.trim())))
  }
  const db = drizzle(binding)
  await ensureAccount(db, 'a'); await ensureAccount(db, 'b')
  const a = await createApp(db, 'a', 'Alpha'); const b = await createApp(db, 'b', 'Beta')
  const owned = [db, 'a', a.id]
  const input = { title: 'Terms', type: 'terms-of-service' }
  const standard = await createDocument(...owned, input)
  const target = [...owned, standard.id]
  await assert.rejects(createDocument(...owned, input), { code: 'DOCUMENT_TYPE_EXISTS' })
  const extras = await Promise.all([1, 2].map(() => createDocument(...owned, { title: 'Another', type: 'custom' })))
  assert.notEqual(extras[0].slug, extras[1].slug)
  assert.equal((await listDocuments(...owned)).length, 3)
  assert.equal((await getDraft(...target)).revision, 0)
  for (const scope of [[db, 'b', a.id, standard.id], [db, 'b', b.id, standard.id], [db, 'a', b.id, standard.id]]) {
    for (const operation of [getDocument, getDraft, deleteDocument]) await assert.rejects(operation(...scope), { code: 'DOCUMENT_NOT_FOUND' })
    await assert.rejects(updateDocument(...scope, { title: 'other' }), { code: 'DOCUMENT_NOT_FOUND' })
    await assert.rejects(writeDraft(...scope, { content: 'other', revision: 0 }), { code: 'DOCUMENT_NOT_FOUND' })
  }
  await assert.rejects(createDocument(db, 'a', b.id, input), { code: 'APP_NOT_FOUND' })
  const results = await Promise.allSettled(['第一份', '第二份'].map(content => writeDraft(...target, { revision: 0, content })))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(results.find(r => r.status === 'rejected').reason.code, 'REVISION_CONFLICT')
  assert.equal((await getDraft(...target)).revision, 1)
  const updated = await updateDocument(...target, { title: 'New title', theme: 'serif' })
  assert.equal(updated.slug, standard.slug)
  assert.equal((await getDocument(...target)).theme, 'serif')
  await assert.rejects(deleteApp(...owned), { code: 'APP_HAS_DOCUMENTS' })
  await deleteDocument(...target)
  await assert.rejects(getDraft(...target), { code: 'DOCUMENT_NOT_FOUND' })
  assert.equal((await binding.prepare('select count(*) as n from document_drafts').first()).n, 2)
})
