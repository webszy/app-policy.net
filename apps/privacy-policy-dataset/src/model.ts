import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { z } from 'zod'

export class Issue extends Error {
  code: string
  status: 'failed' | 'needs_review' | 'unsupported'
  constructor(code: string, status: Issue['status'] = 'needs_review') {
    super(code)
    this.code = code
    this.status = status
  }
}

export function publicAddress(address: string) {
  if (!ipaddr.isValid(address)) return false
  const ip = ipaddr.parse(address)
  if (ip.kind() === 'ipv6' && !ip.match(ipaddr.parse('2000::'), 3)) return false
  return ip.range() === 'unicast'
}

const secret =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|sk-(?:live-|proj-)?[A-Za-z0-9_-]{20,}|eyJ[\w-]{8,}\.eyJ[\w-]{6,}\.[\w-]{8,})|\b(?:authorization\s*:\s*(?:basic|bearer)\s+\S+|(?:set-cookie|cookie)\s*:\s*[\w.-]+=)/i
export function checkText(value: string) {
  if (
    secret.test(value) ||
    /https?:\/\/[^\s/@:]+:[^\s/@]+@/i.test(value) ||
    /(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*["']?\s*[:=]\s*["']?[a-z0-9+/_-]{12}/i.test(
      value
    ) ||
    /[?#&](?:token|signature|session|auth|cookie|sig|x-amz-signature)=[^&#\s)]+/i.test(value)
  )
    throw new Issue('credential_like_content')
  return value
}

export function canonical(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Issue('invalid_url')
  }
  if (
    value.length > 3000 ||
    /[\u0000-\u0020\\]/u.test(value) ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.port ||
    url.username ||
    url.password
  )
    throw new Issue('invalid_url')
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (
    isIP(host)
      ? !publicAddress(host)
      : !host.includes('.') ||
        /(?:^|\.)(?:localhost|local|internal|localdomain|onion|test|invalid|home|lan|arpa)$/.test(host)
  )
    throw new Issue('non_public_address')
  if (!isIP(host)) url.hostname = host
  for (const [key, val] of [...url.searchParams]) {
    if (
      /(?:token|secret|password|credential|signature|session|auth|cookie|api.?key|^key$|^sig$|^code$|^x-amz-)/i.test(
        key
      )
    )
      throw new Issue('credential_in_url')
    checkText(val)
    if (/^utm_|^(?:fbclid|gclid)$/i.test(key)) url.searchParams.delete(key)
  }
  checkText(decodeURIComponentSafe(url.pathname))
  checkText(decodeURIComponentSafe(url.hash))
  url.hash = ''
  return url.href
}
function decodeURIComponentSafe(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Issue('invalid_url')
  }
}

export const hash = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')
const text = z.string().trim().min(1).max(500).transform(checkText)
const field = text.nullish().transform((s) => s ?? null)
const urlField = z
  .string()
  .transform(canonical)
  .nullish()
  .transform((s) => s ?? null)
export const metadata = z
  .strictObject({
    app_name: field,
    app_id: z
      .union([text, z.int().nonnegative().transform(String)])
      .nullish()
      .transform((s) => s ?? null),
    platform: field,
    bundle_id: field,
    developer: field,
    category: field,
    storefront: field,
    app_store_url: urlField,
    privacy_policy_url: urlField,
    developer_website: urlField,
    source_url: urlField,
    language: field,
    topics: z.array(text).default([]),
    metadata_sources: z.array(z.string().transform(canonical)).default([]),
  })
  .refine(
    (a) => Boolean(a.privacy_policy_url || a.app_store_url || (a.platform && (a.app_id || a.bundle_id))),
    'Missing identity'
  )
export type Metadata = z.output<typeof metadata>
export function appKey(a: Metadata) {
  if (a.platform && a.app_id) return `${a.platform.toLowerCase()}:${a.app_id}`
  return `record:${hash(JSON.stringify(a.app_store_url ?? [a.platform, a.bundle_id ?? a.privacy_policy_url, a.app_name])).slice(0, 32)}`
}
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const reference = z.strictObject({
  url: z.string().transform(canonical),
  version: z.int().positive(),
  content_hash: digest,
})
export const appSchema = z.strictObject({
  key: text,
  metadata,
  source: text,
  policies: z.array(reference),
})
export type App = z.output<typeof appSchema>
export const permission = z.strictObject({
  url: z.string().transform(canonical),
  license: text,
  attribution: text,
  evidence: z.string().transform(canonical),
  access_terms: z.string().transform(canonical),
  reviewed_at: z.iso.date(),
  allow_fetch: z.literal(true),
  allow_retention: z.literal(true),
  publication: z.strictObject({
    evidence: z.string().transform(canonical),
    notice: z.string().trim().min(1).max(100000).transform(checkText)
  }).optional(),
  redirects: z.array(z.string().transform(canonical)).default([]),
  browser_assets: z.array(z.string().transform(canonical)).optional(),
  document_base_url: z.string().transform(canonical).optional(),
  license_check: z.strictObject({ url: z.string().transform(canonical), sha256: digest }).optional(),
})
export type Permission = z.output<typeof permission>
const sourceAccess = permission.extend({ allow_fetch: z.boolean(), allow_retention: z.boolean() })
export type SourceAccess = z.output<typeof sourceAccess>
export function reviewedSources(input: unknown) {
  const rows = z.array(sourceAccess).parse(input)
  if (new Set(rows.map((r) => r.url)).size !== rows.length) throw new Issue('duplicate_grant')
  return {
    grants: rows.filter((r) => r.allow_fetch && r.allow_retention).map((r) => permission.parse(r)),
    restricted: rows.filter((r) => !r.allow_fetch || !r.allow_retention)
  }
}
export const policySchema = reference.extend({
  resolved_url: z.string().transform(canonical),
  file: z.string().regex(/^policies\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+\.md$/),
  collected_at: z.iso.datetime(),
  language: field,
  effective_date: field,
  rights: permission,
})
export type Policy = z.output<typeof policySchema>
export const failureSchema = z.strictObject({
  url: z.string().transform(canonical),
  status: z.enum(['failed', 'needs_review', 'unsupported']),
  reason: z.string().regex(/^[a-z0-9_]+$/),
  attempts: z.int().positive(),
  last_attempt: z.iso.datetime(),
})
export type Failure = z.output<typeof failureSchema>
export const frontSchema = z.strictObject({
  id: digest,
  app_name: field,
  app_id: field,
  bundle_id: field,
  platform: field,
  developer: field,
  category: field,
  storefront: field,
  language: field,
  app_store_url: urlField,
  privacy_policy_url: z.string().transform(canonical),
  resolved_url: z.string().transform(canonical),
  effective_date: field,
  collected_at: z.iso.datetime(),
  content_hash: digest,
  document_type: z.literal('privacy_policy'),
  rights_status: text,
})
