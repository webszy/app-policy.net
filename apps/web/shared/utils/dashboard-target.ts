// Only registered dashboard destinations may be used as post-auth redirects.
export function dashboardTarget(value: unknown): string {
  if (typeof value !== 'string') return '/dashboard'
  return /^\/dashboard(?:\/apps\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?:\/documents\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})?)?\/?(?:[?#][^\\\s\p{Cc}]*)?$/u.test(value) ? value : '/dashboard'
}
