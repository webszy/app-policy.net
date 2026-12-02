import { and, desc, eq, sql } from 'drizzle-orm'
import type { DrizzleD1Database } from 'drizzle-orm/d1'
import type { AppList, ManagedApp } from '../../shared/types/app.ts'
import { apps, users } from '../db/schema.ts'

type AppRow = typeof apps.$inferSelect

type AppErrorCode = 'APP_NOT_FOUND' | 'APP_LIMIT_REACHED' | 'INVALID_APP_NAME' | 'FORBIDDEN_ORIGIN' | 'DOCUMENT_NOT_FOUND' | 'DOCUMENT_TYPE_EXISTS' | 'INVALID_DOCUMENT' | 'REVISION_CONFLICT' | 'APP_HAS_DOCUMENTS'
export class AppError extends Error {
  readonly code: AppErrorCode
  constructor(code: AppErrorCode) {
    super(code)
    this.code = code
  }
}

function present(row: Omit<AppRow, 'userId'>): ManagedApp {
  return {
    id: row.id, publicId: row.publicId, name: row.name,
    createdAt: new Date(row.createdAt * 1000).toISOString(),
    updatedAt: new Date(row.updatedAt * 1000).toISOString(),
  }
}

const owned = (owner: string, id: string) => and(eq(apps.id, id), eq(apps.userId, owner))

export async function listApps(db: DrizzleD1Database, owner: string): Promise<AppList> {
  // One snapshot supplies both the quota and the rows, including an empty workspace.
  const rows = await db.select({ limit: users.appLimit, app: apps }).from(users)
    .leftJoin(apps, eq(apps.userId, users.id)).where(eq(users.id, owner))
    .orderBy(desc(apps.updatedAt), desc(apps.id))
  if (!rows[0]) throw new Error('Business account missing')
  const limit = rows[0].limit
  const records = rows.flatMap(row => row.app ? [present(row.app)] : [])
  const used = records.length
  return { apps: records, quota: { used, limit, remaining: Math.max(0, limit - used), canCreate: used < limit } }
}

export async function createApp(db: DrizzleD1Database, owner: string, name: string) {
  const row = await db.get<Omit<AppRow, 'userId'>>(sql`
    INSERT INTO apps (id, user_id, public_id, name)
    SELECT ${crypto.randomUUID()}, id, ${crypto.randomUUID()}, ${name} FROM users
    WHERE id = ${owner} AND app_limit > (SELECT COUNT(*) FROM apps WHERE user_id = ${owner})
    RETURNING id, public_id AS publicId, name, created_at AS createdAt, updated_at AS updatedAt`)
  if (!row) throw new AppError('APP_LIMIT_REACHED')
  return present(row)
}

export async function getApp(db: DrizzleD1Database, owner: string, id: string) {
  const row = await db.select().from(apps).where(owned(owner, id)).get()
  if (!row) throw new AppError('APP_NOT_FOUND')
  return present(row)
}

export async function renameApp(db: DrizzleD1Database, owner: string, id: string, name: string) {
  const [row] = await db.update(apps).set({ name, updatedAt: sql`unixepoch()` })
    .where(owned(owner, id)).returning()
  if (!row) throw new AppError('APP_NOT_FOUND')
  return present(row)
}

export async function deleteApp(db: DrizzleD1Database, owner: string, id: string) {
  const [row] = await db.delete(apps).where(and(owned(owner, id), sql`not exists (select 1 from documents where app_id = ${id})`)).returning({ id: apps.id })
  if (!row) {
    await getApp(db, owner, id)
    throw new AppError('APP_HAS_DOCUMENTS')
  }
}
