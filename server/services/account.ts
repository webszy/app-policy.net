import { eq } from 'drizzle-orm'
import type { DrizzleD1Database } from 'drizzle-orm/d1'
import { users } from '../db/schema.ts'

export async function ensureAccount(db: DrizzleD1Database, userId: string) {
  const [created] = await db.insert(users).values({ id: userId }).onConflictDoNothing().returning()
  if (created) return created
  const account = await db.select().from(users).where(eq(users.id, userId)).get()
  if (!account) throw new Error('Account initialization failed')
  return account
}
