import type { H3Event } from 'h3'
import type { ZodType } from 'zod'
import { AppError } from '../services/apps'

export async function documentInput<T>(event: H3Event, schema: ZodType<T>) {
  if (getHeader(event, 'content-type')?.split(';')[0]?.trim() !== 'application/json') throw new AppError('INVALID_DOCUMENT')
  const result = schema.safeParse(await readBody(event).catch(() => null))
  if (!result.success) throw new AppError('INVALID_DOCUMENT')
  return result.data
}
