import type { ExploreDocumentInfo } from '~/types/explore'
import { explorePath, publicWebUrl } from '~/utils/explore'

function profileDocument(doc: ExploreDocumentInfo, slug: string, unambiguous: boolean) {
  const original = publicWebUrl(doc.sourceUrl)
  const reader = doc.contentAvailable && unambiguous ? explorePath(slug, doc.type) : undefined
  const metadata = { ...doc, sourceUrl: original, reader }
  if (reader) return { ...metadata, status: 'Available' as const }
  if (original) return { ...metadata, status: 'Source only' as const }
  return { ...metadata, status: doc.collectionStatus === 'not-collected' ? 'Not collected' as const : 'Unavailable' as const }
}

export type ProfileDocument = ReturnType<typeof profileDocument>

export function documentLinks(slug: string, summaries: ExploreDocumentInfo[]) {
  // The public reader identifies a document by type alone.
  const types = summaries.map(doc => doc.type)
  return summaries.map(doc => profileDocument(doc, slug, types.indexOf(doc.type) === types.lastIndexOf(doc.type)))
}

export function appSourceLinks(developerWebsite?: string, storeUrl?: string) {
  return [
    { label: 'Developer website', url: publicWebUrl(developerWebsite) },
    { label: 'Store listing', url: publicWebUrl(storeUrl) },
  ].flatMap(source => source.url ? [{ label: source.label, url: source.url }] : [])
}
