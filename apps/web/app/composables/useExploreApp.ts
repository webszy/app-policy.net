import type { ExploreDocumentType } from '~/types/explore'
import { getExploreApp, getExploreDocument } from '~/services/explore'

export async function useExploreApp() {
  const slug = String(useRoute().params.appSlug)
  const { data, error } = await useAsyncData(`explore:app:${slug}`, () => getExploreApp(slug))
  if (error.value) throw error.value
  if (!data.value) throw createError({ statusCode: 404, statusMessage: 'App not found', fatal: true })
  return data.value
}

export async function useExploreDocument(type: ExploreDocumentType) {
  const slug = String(useRoute().params.appSlug)
  const { data, error } = await useAsyncData(`explore:doc:${slug}:${type}`, () => getExploreDocument(slug, type))
  if (error.value) throw error.value
  if (!data.value) throw createError({ statusCode: 404, statusMessage: 'Document not found', fatal: true })
  return data.value
}
