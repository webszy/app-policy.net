import { z } from 'zod'
import { checkText } from '../model.ts'
import { appleId, digest, documentType, storefront, timestamp, url } from '../validators/legal.ts'

export const identity = z.strictObject({ app_id: appleId, storefront })
export type Identity = z.infer<typeof identity>
const shortText = z.string().trim().min(1).max(500).transform(checkText)
const blockId = z.string().regex(/^b[1-9]\d*$/)
const planBlockId = z.string().regex(/^(?:[a-f0-9]{64}\/)?b[1-9]\d*$/)
const linkId = z.string().regex(/^l[1-9]\d*$/)
const reason = z.string().regex(/^[a-z][a-z0-9_]{1,80}$/)
const scope = z.enum(['app_specific', 'company_wide', 'unknown'])
const component = documentType.exclude(['combined_legal_document', 'unknown', 'apple_standard_eula'])
export const extractionPlan = identity
  .extend({
    schema_version: z.literal(1),
    snapshot_id: digest,
    snapshot_hash: digest,
    source_url: url,
    resolved_url: url,
    document_type: documentType.exclude(['unknown', 'apple_standard_eula']),
    included_types: z.array(component).nonempty(),
    scope,
    language: z
      .string()
      .regex(/^[a-z]{2,3}(?:-[a-z0-9]+)*(?:,\s*[a-z]{2,3}(?:-[a-z0-9]+)*)*$/i)
      .nullable(),
    title: shortText.nullable(),
    selected_block_ids: z.array(planBlockId).nonempty(),
    excluded_block_ids: z.array(planBlockId),
    effective_date: shortText.nullable(),
    last_updated_date: shortText.nullable(),
    evidence: z
      .array(
        z.strictObject({
          purpose: z.enum(['type', 'scope', 'boundary', 'language', 'date']),
          block_id: planBlockId
        })
      )
      .nonempty(),
    completeness: z.enum(['complete', 'partial', 'uncertain']),
    needs_review: z.boolean(),
    review_reason: shortText.nullable()
  })
  .superRefine((p, ctx) => {
    const types = p.included_types
    if (
      new Set(types).size !== types.length ||
      (types.length === 1 ? p.document_type !== types[0] : p.document_type !== 'combined_legal_document')
    )
      ctx.addIssue({ code: 'custom', message: 'document types disagree' })
    if (
      p.needs_review !== !!p.review_reason ||
      (!p.needs_review && (p.completeness !== 'complete' || p.scope === 'unknown'))
    )
      ctx.addIssue({ code: 'custom', message: 'incomplete or uncertain scope requires review' })
  })
export type Plan = z.infer<typeof extractionPlan>
export const receipt = identity.extend({
  snapshot_id: digest,
  snapshot_hash: digest,
  source_url: url,
  resolved_url: url,
  mode: z.enum(['static', 'rendered']),
  format: z.enum(['html', 'markdown', 'text']),
  block_count: z.int().nonnegative()
})
export type Receipt = z.infer<typeof receipt>
export const checks = z.strictObject({
  document_type: z.boolean(),
  applies_to_app: z.boolean(),
  start_and_end: z.boolean(),
  final_sections: z.boolean(),
  tables_contacts_appendices: z.boolean(),
  other_products_excluded: z.boolean(),
  navigation_ads_cookies_excluded: z.boolean(),
  wording_unchanged: z.boolean(),
  original_language: z.boolean(),
  hidden_and_unloaded_checked: z.boolean()
})
const review = z.strictObject({
  content_hash: digest,
  first_block_id: blockId,
  last_block_id: blockId,
  checks,
  evidence: z.array(blockId).nonempty(),
  note: shortText
})
const status = z.enum([
  'pending_discovery',
  'pending_extraction',
  'pending_verification',
  'verified',
  'needs_review',
  'blocked',
  'failed'
])
const result = z.strictObject({
  content_hash: digest,
  source_blocks: z.int(),
  unmatched_blocks: z.int(),
  text_matches: z.boolean(),
  structure_matches: z.boolean(),
  links_match: z.boolean()
})
export const attempt = z.strictObject({
  mode: receipt.shape.mode.optional(),
  plans: z.array(extractionPlan),
  results: z.array(result),
  reviews: z.array(review).nullable(),
  passed: z.boolean().nullable(),
  reason: reason.nullable(),
  files: z.array(z.string().regex(/^documents\/[a-f0-9]{64}\.md$/))
})
const classification = z.enum([
  'privacy_policy',
  'terms_of_use',
  'terms_of_service',
  'user_agreement',
  'custom_eula',
  'cookie_policy',
  'refund_policy',
  'subscription_terms',
  'data_processing_agreement',
  'community_guidelines',
  'acceptable_use_policy',
  'apple_standard_eula',
  'combined_legal_document',
  'legal_candidate',
  'legal_directory',
  'metadata_source',
  'app_website',
  'developer_website',
  'support',
  'unrelated'
])
const subject = z.enum(['metadata', 'website', 'privacy', 'terms', 'eula'])
const resolution = z.enum(['not_found', 'needs_review', 'blocked', 'failed'])
const pageWork = z.strictObject({
  source_url: url,
  snapshot: receipt.nullable(),
  require_scoped_blocks: z.boolean().optional(),
  status,
  attempts: z.array(attempt),
  failures: z.int().nonnegative()
})
const tools = [
  'next',
  'metadata',
  'urls',
  'snapshot',
  'render',
  'links',
  'dom',
  'blocks',
  'classify',
  'extract',
  'verify',
  'save',
  'outcome',
  'finish',
  'baseline',
  'retry'
] as const
export const addressedTool = z.object({ ...identity.shape, tool: z.enum(tools) })
export const agentTask = identity.extend({
  schema_version: z.literal(1),
  status,
  finished: z.boolean(),
  pages: z.array(pageWork),
  decisions: z.array(
    z.strictObject({
      snapshot_id: digest,
      source_url: url,
      target_url: url,
      link_id: linkId.nullable(),
      block_ids: z.array(blockId),
      classification,
      scope,
      basis: shortText
    })
  ),
  events: z.array(
    z.strictObject({
      at: timestamp,
      tool: z.enum(tools),
      source_url: url.nullable(),
      snapshot_id: digest.nullable(),
      outcome: z.enum(['ok', 'error']),
      reason: reason.nullable()
    })
  )
})
export type AgentTask = z.infer<typeof agentTask>
export type PageWork = z.infer<typeof pageWork>
export type Attempt = z.infer<typeof attempt>
export const newTask = (id: Identity): AgentTask => ({
  app_id: id.app_id,
  storefront: id.storefront,
  schema_version: 1,
  status: 'pending_discovery',
  finished: false,
  pages: [],
  decisions: [],
  events: []
})

const pageRequest = identity.extend({ source_url: url })
const bound = pageRequest.extend({ snapshot_id: digest })
export const attemptAddress = z.object({ ...bound.shape, tool: z.enum(['extract', 'verify']) })
const view = bound.extend({
  offset: z.int().nonnegative().default(0),
  limit: z.int().min(1).max(500).default(100)
})
export const request = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('schema') }),
  z.strictObject({ tool: z.literal('init') }),
  z.strictObject({ tool: z.literal('next') }),
  ...(['metadata', 'urls', 'finish', 'retry'] as const).map((t) => identity.extend({ tool: z.literal(t) })),
  pageRequest.extend({ tool: z.literal('snapshot') }),
  bound.extend({ tool: z.literal('render'), reason: shortText }),
  ...(['dom', 'links', 'blocks'] as const).map((t) => view.extend({ tool: z.literal(t) })),
  bound.extend({
    tool: z.literal('classify'),
    link_id: linkId.nullable(),
    block_ids: z.array(blockId),
    classification,
    scope,
    basis: shortText
  }),
  bound.extend({ tool: z.literal('baseline') }),
  bound.extend({ tool: z.literal('extract'), plans: z.array(extractionPlan).min(1).max(32) }),
  bound.extend({ tool: z.literal('verify'), reviews: z.array(review).min(1).max(32) }),
  bound.extend({ tool: z.literal('save') }),
  identity.extend({ tool: z.literal('outcome'), subject, status: resolution, reason, evidence_url: url })
])
export type Request = z.infer<typeof request>
export const maxFailures = 3
