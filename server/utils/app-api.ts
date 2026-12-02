import type { H3Event } from 'h3'
import { appInput } from '../../shared/schemas/app'
import { requestDatabase } from '../db'
import { ensureAccount } from '../services/account'
import { AppError } from '../services/apps'

const status = { DOCUMENT_NOT_FOUND: 404, DOCUMENT_TYPE_EXISTS: 409, INVALID_DOCUMENT: 400, REVISION_CONFLICT: 409, APP_HAS_DOCUMENTS: 409, APP_NOT_FOUND: 404, APP_LIMIT_REACHED: 409, INVALID_APP_NAME: 400, FORBIDDEN_ORIGIN: 403 }

export function appEndpoint<T>(action: (event: H3Event, db: ReturnType<typeof requestDatabase>, owner: string) => Promise<T>) {
  return defineEventHandler(async (event) => {
    try {
      const owner = requireAuth(event)
      if (!['GET', 'HEAD'].includes(event.method) && getHeader(event, 'origin') !== getRequestURL(event).origin) {
        throw new AppError('FORBIDDEN_ORIGIN')
      }
      const db = requestDatabase(event)
      if (!getRouterParam(event, 'id')) await ensureAccount(db, owner)
      return await action(event, db, owner)
    }
    catch (error) {
      if (error instanceof AppError) {
        setResponseStatus(event, status[error.code])
        return { error: error.code }
      }
      const anonymous = isError(error) && error.statusCode === 401
      setResponseStatus(event, anonymous ? 401 : 503)
      return { error: anonymous ? 'UNAUTHENTICATED' : 'APP_UNAVAILABLE' }
    }
  })
}

export async function readAppName(event: H3Event) {
  if (getHeader(event, 'content-type')?.split(';')[0]?.trim() !== 'application/json') throw new AppError('INVALID_APP_NAME')
  const parsed = appInput.safeParse(await readBody(event).catch(() => null))
  if (!parsed.success) throw new AppError('INVALID_APP_NAME')
  return parsed.data.name
}
