export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('request', (event) => {
    // The Clerk SSR plugin may serialize session state on public HTML too.
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    const config = useRuntimeConfig(event)
    if (!config.public.clerkConfigured) return
    // Supply the request-scoped Worker secret before Clerk's H3 middleware runs.
    config.clerk.secretKey = event.context.cloudflare?.env?.NUXT_CLERK_SECRET_KEY || config.clerk.secretKey
    if (!config.clerk.secretKey) throw createError({ statusCode: 503, statusMessage: 'Authentication unavailable' })
  })
})
