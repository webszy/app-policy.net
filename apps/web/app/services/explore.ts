import type { ExploreApp, ExploreAppSummary, ExploreDocument, ExploreDocumentInfo, ExploreDocumentType } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { samplePrivacy, samples, sampleTerms } from '~/mocks/explore'

type Sample = typeof samples[number]
const kinds = { privacy_policy: 'privacy-policy', terms_of_service: 'terms-of-service' } as const

function summary(sample: Sample): ExploreAppSummary {
  return {
    slug: sample.slug,
    name: sample.app_name,
    developer: sample.developer_name,
    isExample: true,
    icon: sample.icon,
    category: sample.primary_category,
    platforms: sample.platforms,
    storeRegions: sample.storefronts.map(region => region.toUpperCase()),
    documentTypes: sample.documents.map(kind => kinds[kind]),
  }
}

export async function listExploreApps(): Promise<ExploreAppSummary[]> {
  return samples.map(summary)
}

export async function listFeaturedApps(): Promise<ExploreAppSummary[]> {
  return samples.slice(0, 3).map(summary)
}

function documentInfo(sample: Sample, type: ExploreDocumentType): ExploreDocumentInfo {
  return { id: `${sample.slug}/${type}`, contentAvailable: true, type, title: documentNames[type], language: 'English', lastCheckedAt: sample.checked }
}

export async function getExploreApp(slug: string): Promise<ExploreApp | null> {
  const sample = samples.find(app => app.slug === slug)
  if (!sample) return null
  const app = summary(sample)
  return {
    ...app,
    identifier: sample.bundle_id,
    documents: app.documentTypes.map(type => documentInfo(sample, type)),
  }
}

export async function getExploreDocument(slug: string, type: ExploreDocumentType): Promise<{ app: ExploreAppSummary, doc: ExploreDocument } | null> {
  const sample = samples.find(app => app.slug === slug)
  if (!sample || !sample.documents.some(kind => kinds[kind] === type)) return null
  return {
    app: summary(sample),
    doc: { ...documentInfo(sample, type), markdown: type === 'privacy-policy' ? samplePrivacy(sample) : sampleTerms(sample) },
  }
}
