import type { ExploreDocumentType } from '~/types/explore'
import { getExploreApp } from '~/services/explore'

import { getExploreReader } from '~/services/explore-reader'

export async function useExploreApp() {
  const slug = String(useRoute().params.appSlug)
  const { data, error } = await useAsyncData(`explore:app:${slug}`, () => getExploreApp(slug))
  if (error.value) throw error.value
  if (!data.value) throw createError({ statusCode: 404, statusMessage: 'App not found', fatal: true })
  return data.value
}

export async function useExploreDocument(type: ExploreDocumentType) {
  const slug = String(useRoute().params.appSlug)
  const { data, error } = await useAsyncData(`explore:doc:${slug}:${type}`, () => getExploreReader(slug, type), { deep: false })
  if (error.value) throw createError({ statusCode: 500, statusMessage: 'Document unavailable', fatal: true })
  if (!data.value) throw createError({ statusCode: 404, statusMessage: 'Document not found', fatal: true })
  return data.value
}
