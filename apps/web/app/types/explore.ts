import type { DocumentInfo } from '~~/shared/schemas/document'

export type ExploreDocumentType = Exclude<DocumentInfo['type'], 'custom'>
export const documentNames: Record<ExploreDocumentType, string> = {
  'privacy-policy': 'Privacy Policy',
  'terms-of-service': 'Terms of Service',
}

export interface ExploreDocumentInfo {
  id: string
  contentAvailable: boolean
  representation?: 'original' | 'archive' | 'summary'
  collectionStatus?: 'not-collected'
  storeRegion?: string
  collectedAt?: string
  effectiveDate?: string
  type: ExploreDocumentType
  title: string
  language?: string
  sourceUrl?: string
  lastCheckedAt?: string
}

export interface ExploreDocument extends ExploreDocumentInfo {
  markdown: string
}

export interface ExploreAppSummary {
  slug: string
  name: string
  developer: string
  isExample: boolean
  category?: string
  platforms: string[]
  storeRegions: string[]
  icon?: 'fold' | 'meter' | 'leaf' | 'orbit' | 'grid' | 'wave' | 'arch' | 'stack'
  iconUrl?: string
  documentTypes: ExploreDocumentType[]
}

export interface ExploreApp extends ExploreAppSummary {
  appStoreId?: string
  identifier?: string
  developerWebsite?: string
  storeUrl?: string
  documents: ExploreDocumentInfo[]
}

export type ExploreFacet = 'category' | 'platform' | 'region' | 'document'
export type ExploreFilters = Partial<Record<ExploreFacet, string>>
export type ExploreParams = ExploreFilters & { q?: string, sort?: string, page?: string }
export interface ExploreFacetGroup {
  key: ExploreFacet
  label: string
  all: string
  options: { value: string, label: string, count: number }[]
}
