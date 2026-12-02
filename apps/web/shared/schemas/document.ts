import { z } from 'zod'

export const types = ['privacy-policy', 'terms-of-service', 'custom'] as const
export const themes = ['default', 'minimal', 'serif'] as const
export const draftByteLimit = 512 * 1024
export const byteLength = (text: string) => new TextEncoder().encode(text).length
const title = z.string().trim().min(1).max(160)
export const newDocument = z.strictObject({ title, type: z.enum(types) })
export const editDocument = z.strictObject({ title: title.optional(), theme: z.enum(themes).optional() }).refine(value => Object.keys(value).length > 0)
export const saveDraft = z.strictObject({ content: z.string().refine(value => byteLength(value) <= draftByteLimit), revision: z.number().int().nonnegative() })
export type DocumentInfo = { id: string, appId: string, slug: string, createdAt: number, updatedAt: number, theme: typeof themes[number] } & z.infer<typeof newDocument>
export type Draft = { content: string, revision: number, updatedAt: number }
