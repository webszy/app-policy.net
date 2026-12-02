import { dashboardTarget } from '~~/shared/utils/dashboard-target'

export default defineNuxtRouteMiddleware(async (to) => {
  // Forward the incoming cookie during SSR, and recheck on client navigation.
  const response = await useRequestFetch().raw('/api/account', { ignoreResponseError: true, retry: 0 })
  if (response.status === 401) {
    return navigateTo({ path: '/sign-in', query: { returnTo: dashboardTarget(to.fullPath) } })
  }
  if (!response.ok) throw createError({ statusCode: 503, statusMessage: 'Account unavailable' })
})
