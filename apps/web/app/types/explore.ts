import type { DocumentInfo } from '~~/shared/schemas/document'

export type ExploreDocumentType = Exclude<DocumentInfo['type'], 'custom'>
export const documentNames: Record<ExploreDocumentType, string> = {
  'privacy-policy': 'Privacy Policy',
  'terms-of-service': 'Terms of Service',
}

export interface ExploreDocumentInfo {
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
  identifier?: string
  developerWebsite?: string
  storeUrl?: string
  documents: ExploreDocumentInfo[]
}
