import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { DrizzleD1Database } from 'drizzle-orm/d1'
import type { DocumentInfo, Draft } from '../../shared/schemas/document.ts'
import { apps, documents, drafts } from '../db/schema.ts'
import { AppError, getApp } from './apps.ts'

type DB = DrizzleD1Database
const ownedApp = (db: DB, owner: string, appId: string) => db.select({ id: apps.id }).from(apps).where(and(eq(apps.id, appId), eq(apps.userId, owner)))
const scope = (db: DB, owner: string, appId: string, id: string) => and(eq(documents.id, id), inArray(documents.appId, ownedApp(db, owner, appId)))
const ownedDocument = (db: DB, owner: string, appId: string, id: string) => db.select({ id: documents.id }).from(documents).where(scope(db, owner, appId, id))

function summaries(db: DB) {
  return db.select({ id: documents.id, appId: documents.appId, type: documents.type, title: documents.title, slug: documents.slug, theme: documents.theme, createdAt: documents.createdAt,
    updatedAt: sql<number>`max(${documents.updatedAt}, ${drafts.updatedAt})`.as('last_updated'),
  }).from(documents).innerJoin(drafts, eq(drafts.documentId, documents.id))
}

export async function listDocuments(db: DB, owner: string, appId: string) {
  await getApp(db, owner, appId)
  return summaries(db).where(inArray(documents.appId, ownedApp(db, owner, appId))).orderBy(desc(sql`last_updated`), documents.id)
}

export async function getDocument(db: DB, owner: string, appId: string, id: string) {
  const row = await summaries(db).where(scope(db, owner, appId, id)).get()
  if (!row) throw new AppError('DOCUMENT_NOT_FOUND')
  return row
}

export async function createDocument(db: DB, owner: string, appId: string, input: Pick<DocumentInfo, 'title' | 'type'>) {
  const id = crypto.randomUUID()
  const slug = input.type === 'custom' ? `document-${crypto.randomUUID()}` : input.type
  // Both INSERTs are scoped. A duplicate standard type produces neither a document nor a draft.
  const [created] = await db.batch([
    db.insert(documents).select(sql`select ${id}, id, ${input.title}, ${input.type}, ${slug}, 'default', unixepoch(), unixepoch() from apps where id = ${appId} and user_id = ${owner}`).onConflictDoNothing().returning(),
    db.insert(drafts).select(sql`select id, '', 0, unixepoch(), unixepoch() from documents where ${scope(db, owner, appId, id)}`),
  ])
  if (created[0]) return created[0]
  await getApp(db, owner, appId)
  throw new AppError('DOCUMENT_TYPE_EXISTS')
}

export async function updateDocument(db: DB, owner: string, appId: string, id: string, input: Partial<Pick<DocumentInfo, 'title' | 'theme'>>) {
  const [row] = await db.update(documents).set({ ...input, updatedAt: sql`unixepoch()` }).where(scope(db, owner, appId, id)).returning()
  if (!row) throw new AppError('DOCUMENT_NOT_FOUND')
  return row
}

export async function deleteDocument(db: DB, owner: string, appId: string, id: string) {
  const [row] = await db.delete(documents).where(scope(db, owner, appId, id)).returning({ id: documents.id })
  if (!row) throw new AppError('DOCUMENT_NOT_FOUND')
  return row
}

export async function getDraft(db: DB, owner: string, appId: string, id: string) {
  const draft = await db.select({ content: drafts.content, revision: drafts.revision, updatedAt: drafts.updatedAt }).from(drafts).where(inArray(drafts.documentId, ownedDocument(db, owner, appId, id))).get()
  if (!draft) throw new AppError('DOCUMENT_NOT_FOUND')
  return draft
}

export async function writeDraft(db: DB, owner: string, appId: string, id: string, input: Pick<Draft, 'content' | 'revision'>) {
  const [saved] = await db.update(drafts).set({ content: input.content, revision: sql`${drafts.revision} + 1`, updatedAt: sql`unixepoch()` })
    .where(and(inArray(drafts.documentId, ownedDocument(db, owner, appId, id)), eq(drafts.revision, input.revision)))
    .returning({ revision: drafts.revision, updatedAt: drafts.updatedAt })
  if (saved) return saved
  await getDocument(db, owner, appId, id)
  throw new AppError('REVISION_CONFLICT')
}
