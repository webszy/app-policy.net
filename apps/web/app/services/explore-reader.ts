import { getExploreApp, getExploreDocument } from '~/services/explore'
import type { ExploreDocumentType } from '~/types/explore'
import { appSourceLinks, documentLinks } from '~/utils/explore-documents'

export async function getExploreReader(slug: string, type: ExploreDocumentType) {
  const record = await getExploreApp(slug)
  if (!record) return null
  const { documents: summaries, developerWebsite, storeUrl, ...app } = record
  const documents = documentLinks(slug, summaries)
  const matches = documents.filter(doc => doc.type === type)
  const doc = matches[0]
  if (matches.length !== 1 || !doc || doc.status === 'Unavailable') return null
  let markdown = ''
  if (doc.status === 'Available') {
    const body = await getExploreDocument(slug, type)
    if (!body || body.doc.id !== doc.id || !body.doc.contentAvailable || !body.doc.markdown.trim()) {
      throw new Error('Document content could not be loaded')
    }
    markdown = body.doc.markdown
  }
  return { app, doc, markdown, documents, sources: appSourceLinks(developerWebsite, storeUrl) }
}

export type ReaderEntry = NonNullable<Awaited<ReturnType<typeof getExploreReader>>>
