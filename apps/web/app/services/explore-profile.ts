import { getExploreApp, listExploreApps } from '~/services/explore'
import { categoryByName } from '~/data/categories'
import { appSourceLinks, documentLinks } from '~/utils/explore-documents'

export async function getExploreProfile(slug: string) {
  const record = await getExploreApp(slug)
  if (!record) return { profile: null }
  const { documents: summaries, developerWebsite, storeUrl, ...app } = record
  const documents = documentLinks(slug, summaries)
  const appSources = appSourceLinks(developerWebsite, storeUrl)
  const sources = [
    ...appSources.map(source => ({ ...source, id: source.label })),
    ...documents.flatMap(doc => {
      if (!doc.sourceUrl) return []
      const label = [`Original ${doc.title}`, doc.storeRegion, doc.language].filter(Boolean).join(' · ')
      return [{ id: doc.id, label, url: doc.sourceUrl }]
    }),
  ].map(source => ({ ...source, host: new URL(source.url).hostname }))
  const related = app.category ? (await listExploreApps()).filter(other => other.slug !== slug && other.category === app.category).slice(0, 4) : []
  const categoryPath = categoryByName(app.category)?.path
  const title = `${app.name} Legal Documents | app-policy`
  const description = `Explore the legal profile of ${app.name}, including app information, document availability and original sources.`
  return { profile: { app, documents, appSources, sources, related, categoryPath, title, description } }
}

export type ExploreProfile = NonNullable<Awaited<ReturnType<typeof getExploreProfile>>['profile']>
