import type { AuthFn } from '@clerk/nuxt/server'
import type { H3Event } from 'h3'

export function sessionUserId(event: H3Event) {
  const auth: AuthFn | undefined = event.context.auth
  return auth?.({ acceptsToken: 'session_token' }).userId ?? null
}

export function requireAuth(event: H3Event) {
  const userId = sessionUserId(event)
  if (!userId) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  return userId
}
