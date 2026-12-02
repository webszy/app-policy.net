import { requestDatabase } from '../db'
import { ensureAccount } from '../services/account'

export default defineEventHandler(async (event) => {
  try {
    const userId = requireAuth(event)
    const { appLimit } = await ensureAccount(requestDatabase(event), userId)
    return { appLimit }
  }
  catch (error) {
    const unauthorized = isError(error) && error.statusCode === 401
    setResponseStatus(event, unauthorized ? 401 : 503)
    return { error: unauthorized ? 'UNAUTHENTICATED' : 'ACCOUNT_UNAVAILABLE' }
  }
})
