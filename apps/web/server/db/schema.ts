import { sql } from 'drizzle-orm'
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { themes, types } from '../../shared/schemas/document.ts'

const timestamps = () => ({
  createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
  updatedAt: integer('updated_at').notNull().default(sql`(unixepoch())`),
})

export const users = sqliteTable('users', {
  id: text('id').primaryKey().notNull(),
  appLimit: integer('app_limit').notNull().default(1),
  ...timestamps(),
}, table => [check('users_app_limit', sql`${table.appLimit} in (1, 20)`)])

export const apps = sqliteTable('apps', {
  id: text('id').primaryKey().notNull().$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull().references(() => users.id),
  publicId: text('public_id').notNull().unique().$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  ...timestamps(),
}, table => [index('apps_user_id_idx').on(table.userId)])

export const documents = sqliteTable('documents', {
  id: text('id').primaryKey().notNull(),
  appId: text('app_id').notNull().references(() => apps.id),
  title: text('title').notNull(),
  type: text('type', { enum: types }).notNull(),
  slug: text('slug').notNull(),
  theme: text('theme', { enum: themes }).notNull().default('default'),
  ...timestamps(),
}, table => [
  uniqueIndex('documents_app_slug').on(table.appId, table.slug),
  uniqueIndex('documents_standard_type').on(table.appId, table.type).where(sql`${table.type} <> 'custom'`),
  check('documents_type', sql`${table.type} in ('privacy-policy','terms-of-service','custom')`),
  check('documents_theme', sql`${table.theme} in ('default','minimal','serif')`),
])

export const drafts = sqliteTable('document_drafts', {
  documentId: text('document_id').primaryKey().notNull().references(() => documents.id, { onDelete: 'cascade' }),
  content: text('content').notNull().default(''),
  revision: integer('revision').notNull().default(0),
  ...timestamps(),
})
