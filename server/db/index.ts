// Wrangler generates ambient declarations without module exports.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../worker-configuration.d.ts" />
import type { H3Event } from 'h3'
import { drizzle } from 'drizzle-orm/d1'

export function requestDatabase(event: H3Event) {
  const binding: D1Database | undefined = event.context.cloudflare?.env?.DB
  if (!binding) throw createError({ statusCode: 503, statusMessage: 'Database unavailable' })
  return drizzle(binding)
}
