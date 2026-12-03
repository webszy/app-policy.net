import type { ExploreDocumentType } from '~/types/explore'

export function explorePath(slug: string, type?: ExploreDocumentType) {
  const base = `/explore/${encodeURIComponent(slug)}`
  return type ? `${base}/${type}` : base
}

export function publicWebUrl(raw?: string) {
  if (!raw) return
  try {
    const url = new URL(raw)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  }
  catch { /* Omit invalid source metadata. */ }
}
