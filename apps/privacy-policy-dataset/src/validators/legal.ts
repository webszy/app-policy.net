import { z } from 'zod'
import { canonical, checkText, permission } from '../model.ts'
import { budgetConfig } from '../agent/budget.ts'

export const url = z.string().transform(canonical)
export const text = z.string().min(1).transform(checkText)
const optional = <T extends z.ZodType>(schema: T) => schema.nullable().default(null)
export const timestamp = z.iso.datetime()
export const storefront = z.enum(['us', 'cn'])
export const chartType = z.enum(['top-free', 'top-paid'])
export const category = z.string().regex(/^(?:all-apps|kids|\d{4})$/)
export const platform = z.literal('ios')
export const appleId = z.string().regex(/^[1-9]\d{0,18}$/)
export const status = z.enum([
  'pending',
  'running',
  'success',
  'duplicate',
  'not_found',
  'unsupported',
  'needs_review',
  'blocked',
  'failed'
])
export const chartStatus = z.enum(['pending', 'pending_snapshot', 'running', 'completed', 'partial', 'failed', 'blocked', 'unavailable'])
export const primaryTypes = [
  'privacy_policy',
  'terms_of_service',
  'terms_of_use',
  'user_agreement',
  'custom_eula'
] as const
export const documentType = z.enum([
  ...primaryTypes,
  'apple_standard_eula',
  'combined_legal_document',
  'unknown',
  'cookie_policy',
  'refund_policy',
  'subscription_terms',
  'data_processing_agreement',
  'community_guidelines',
  'acceptable_use_policy'
])
export type DocType = z.infer<typeof documentType>
export const standardEula = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
export const urlFields = [
  'developer_website_url',
  'app_website_url',
  'support_url',
  'developer_store_url',
  'privacy_policy_url',
  'terms_of_service_url',
  'terms_of_use_url',
  'user_agreement_url',
  'eula_url',
  'privacy_choices_url'
] as const
export const linkField = z.enum([...urlFields, 'seller_website_url', 'legal_url', 'source_url'])
export type LinkField = z.infer<typeof linkField>
const originalUrl = z.string().transform((value) => {
  canonical(value)
  return checkText(value)
})
export const urlFieldsSchema = Object.fromEntries(urlFields.map((k) => [k, optional(originalUrl)])) as Record<
  (typeof urlFields)[number],
  ReturnType<typeof optional<typeof originalUrl>>
>
export const metadataSchema = z
  .strictObject({
    platform,
    app_id: appleId,
    storefront,
    bundle_id: optional(text),
    app_name: optional(text),
    subtitle: optional(text),
    description: optional(text),
    icon_url: optional(url),
    developer_id: optional(appleId),
    developer_name: optional(text),
    seller_name: optional(text),
    ...urlFieldsSchema,
    primary_category_id: optional(appleId),
    primary_category: optional(text),
    category_ids: optional(z.array(appleId)),
    categories: optional(z.array(text)),
    app_store_url: optional(url),
    supported_languages: optional(z.array(text)),
    price: optional(z.number().nonnegative()),
    currency: optional(text),
    formatted_price: optional(text),
    is_free: optional(z.boolean()),
    has_in_app_purchases: optional(z.boolean()),
    version: optional(text),
    release_date: optional(text),
    current_version_release_date: optional(text),
    rating: optional(z.number().min(0).max(5)),
    rating_count: optional(z.int().nonnegative()),
    minimum_os_version: optional(text),
    content_rating: optional(text),
    source_url: optional(url),
    collected_at: optional(timestamp),
    metadata_status: status.default('pending'),
    // Keep absent keys absent when hashing snapshots written by earlier versions.
    seller_website_url: originalUrl.nullish(),
    supported_devices: z.array(text).nullish(),
    source_type: z.enum(['apple-rss', 'apple-legacy-rss', 'apple-lookup', 'apple-search']).optional()
  })
  .refine((row) => {
    if (!row.app_store_url) return true
    const u = new URL(row.app_store_url)
    return (
      ['apps.apple.com', 'itunes.apple.com'].includes(u.hostname) &&
      u.pathname.split('/')[1] === row.storefront &&
      u.pathname.match(/\/id(\d+)\/?$/)?.[1] === row.app_id
    )
  }, 'store URL disagrees with app identity or storefront')
export type Metadata = z.infer<typeof metadataSchema>
export const regionKey = (row: Pick<Metadata, 'platform' | 'app_id' | 'storefront'>) =>
  `${row.platform}:${row.app_id}:${row.storefront}`
export const discovery = z.strictObject({
  field: linkField,
  original_url: originalUrl,
  resolved_url: optional(url),
  discovered_from: url,
  discovery_method: z.enum([
    'import',
    'lookup',
    'description',
    'website',
    'footer',
    'legal',
    'support',
    'privacy',
    'explicit_reference'
  ]),
  discovered_at: timestamp
})
export type Discovery = z.infer<typeof discovery>
export const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const front = z.strictObject({
  id: digest,
  document_type: documentType,
  included_types: z.array(documentType),
  title: optional(text),
  language: optional(text),
  source_url: url,
  resolved_url: url,
  effective_date: optional(text),
  last_updated_date: optional(text),
  collected_at: timestamp,
  content_hash: digest,
  rights_status: text
})
export type Front = z.infer<typeof front>
export const observation = z.strictObject({
  source_url: url,
  resolved_url: url,
  slot: z.string().refine((value) => {
    if (value === 'whole') return true
    const [kind, language, ...extra] = value.split('.')
    return (
      !extra.length &&
      documentType.safeParse(kind).success &&
      (language === undefined || /^[a-z]{2,3}(?:-[a-z0-9]+)*(?:\+[a-z]{2,3}(?:-[a-z0-9]+)*)*$/.test(language))
    )
  }),
  document_type: documentType,
  included_types: z.array(documentType),
  content_hash: digest,
  version: z.int().positive(),
  collected_at: timestamp,
  rights: permission
})
const currentRef = observation.pick({ source_url: true, slot: true, version: true })
export const versionRef = (o: Observation) => ({ source_url: o.source_url, slot: o.slot, version: o.version })
export const documentSource = observation.pick({
  source_url: true,
  resolved_url: true,
  content_hash: true,
  rights: true
})
export type Observation = z.infer<typeof observation>
export const problem = z.strictObject({
  stage: z.enum(['metadata', 'website', 'document']),
  url: optional(url),
  field: linkField.nullable(),
  status,
  document_type: documentType.nullable().optional(),
  reason: z.string().regex(/^[a-z0-9_]+$/),
  attempts: z.int().positive(),
  at: timestamp
})
export type Problem = z.infer<typeof problem>
export const metadataUse = z.strictObject({
  source_url: url,
  evidence: url,
  status: z.enum(['allowed', 'conditional']),
  scope: z.enum(['reviewed_metadata', 'discovery_fields'])
})
export const recordSchema = metadataSchema.safeExtend({
  seller_website_url: optional(originalUrl),
  supported_devices: optional(z.array(text)),
  collection_source: z.enum(['independent', 'chart']).optional(),
  links: z.array(discovery).default([]),
  website_status: status.default('pending'),
  privacy_policy_status: status.default('pending'),
  terms_status: status.default('pending'),
  eula_status: status.default('pending'),
  observations: z.array(observation).default([]),
  operation: z
    .strictObject({ mode: z.enum(['run', 'retry', 'refresh']), completed_urls: z.array(url) })
    .nullable()
    .default(null),
  current_documents: z.array(currentRef).optional(),
  document_sources: z.array(documentSource).default([]),
  problems: z.array(problem).default([]),
  finished_at: optional(timestamp),
  created_at: timestamp,
  metadata_evidence: z.array(url).default([]),
  metadata_rights: z.array(url).default([]),
  metadata_uses: z.array(metadataUse).optional(),
  document_language: optional(text)
})
export type AppRecord = z.infer<typeof recordSchema>
export function currentObservations(app: AppRecord) {
  if (app.current_documents)
    return app.observations.filter((o) =>
      app.current_documents!.some(
        (r) => r.source_url === o.source_url && r.slot === o.slot && r.version === o.version
      )
    )
  const latest = new Map<string, Observation>()
  for (const o of app.observations) latest.set(JSON.stringify([o.source_url, o.slot]), o)
  return [...latest.values()]
}
export const developerSchema = z.strictObject({
  platform,
  developer_id: appleId,
  storefronts: z.array(
    z.strictObject({
      storefront,
      developer_name: optional(text),
      seller_name: optional(text),
      developer_store_url: optional(url),
      developer_website_url: optional(url),
      app_ids: z.array(appleId)
    })
  )
})
export const deviceScope = z.enum(['iphone', 'ipad', 'universal', 'unspecified'])
export const chart = z.strictObject({
  storefront, chart: chartType, category,
  device: z.literal('iphone'), // Historical spelling of the requested device, including in hashed snapshots.
  requested_device: z.literal('iphone').optional()
})
export type Chart = z.infer<typeof chart>
export const chartKey = (c: Chart) => `${c.storefront}.${c.chart}.${c.category}`
export const entry = z.strictObject({
  rank: z.int().min(1).max(100),
  app_id: appleId,
  metadata: metadataSchema.optional()
})
export const snapshot = chart
  .extend({
    id: digest,
    captured_at: timestamp,
    source_url: url,
    rights_evidence: url,
    device_evidence: url.nullable(),
    source_device_scope: deviceScope.optional(),
    metadata_retention_status: z.enum(['allowed', 'conditional']).optional(),
    source: text,
    limit: z.int().min(1).max(100),
    entries: z.array(entry).max(100)
  })
  .superRefine((s, ctx) => {
    if ((s.source_device_scope ?? s.device) !== 'unspecified' && !s.device_evidence)
      ctx.addIssue({ code: 'custom', message: 'device scope needs source evidence' })
    if (
      s.entries.some(
        (e, i) =>
          e.rank !== i + 1 ||
          e.rank > s.limit ||
          (e.metadata && (e.metadata.storefront !== s.storefront || e.metadata.app_id !== e.app_id))
      )
    )
      ctx.addIssue({ code: 'custom', message: 'snapshot ranks or region mismatch' })
  })
export type Snapshot = z.infer<typeof snapshot>
export const snapshotDevice = (s: Snapshot) => s.source_device_scope ?? s.device
export const taskState = chart.extend({
  workflow: z.literal('agent').optional(),
  source_review: digest.optional(),
  status: chartStatus,
  snapshot_id: digest.nullable(),
  started_at: timestamp.nullable(),
  ended_at: timestamp.nullable(),
  reason: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .nullable(),
  processed: z.array(appleId),
  baseline: z.strictObject({
    apps: z.array(appleId),
    developers: z.array(appleId),
    documents: z.array(digest)
  })
})
export type Task = z.infer<typeof taskState>
export const appleSource = z.enum(['apple-rss', 'apple-legacy-rss', 'apple-lookup', 'apple-search'])
export const approval = z.strictObject({
  source: appleSource,
  evidence: url,
  reviewed_at: z.iso.date(),
  allow_internal_metadata: z.literal(true),
  device_evidence: optional(url)
})
const policyStatus = z.enum(['allowed', 'conditional', 'unverified', 'restricted', 'unavailable', 'needs_review'])
export const sourcePolicy = z.strictObject({
  source_id: appleSource,
  source_type: z.enum(['ranked_feed', 'metadata_lookup', 'keyword_search']),
  official: z.boolean(),
  access_status: policyStatus,
  discovery_status: policyStatus,
  metadata_retention_status: policyStatus,
  metadata_scope: z.enum(['discovery_fields', 'reviewed_metadata']).optional(),
  website_discovery_status: policyStatus,
  document_retention_status: policyStatus,
  publication_status: policyStatus,
  evidence_urls: z.array(url).min(1),
  applicable_restrictions: z.array(text).min(1),
  reviewed_at: z.iso.date(),
  reason: z.string().regex(/^[a-z0-9_]+$/)
})
export const sitePermission = z.strictObject({
  url,
  scope: z.enum(['url', 'origin', 'path_prefix']).optional(),
  redirects: z.array(url).default([]),
  evidence: url,
  reviewed_at: z.iso.date(),
  access_terms: url.optional(),
  metadata_rights_evidence: url.optional(),
  allow_discovery: z.boolean()
})
export const settings = z.strictObject({
  device: z.literal('iphone'),
  limit: z.int().min(1).max(100),
  chart_concurrency: z.literal(1),
  concurrency: z.int().min(1).max(12),
  max_depth: z.int().min(0).max(10),
  max_pages: z.int().min(0).max(100),
  budget: budgetConfig.prefault({}),
  source_approvals: z.array(approval),
  source_policies: z.array(sourcePolicy).refine(rows => new Set(rows.map(r => r.source_id)).size === rows.length,
    'duplicate source policy').optional(),
  website_permissions: z.array(sitePermission)
})
export type Settings = z.infer<typeof settings>
