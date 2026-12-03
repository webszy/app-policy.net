import { hash, Issue, type Permission, type SourceAccess } from '../model.ts'
import { metadataSchema, type Chart, type Metadata, type Settings, type Snapshot } from '../validators/legal.ts'

export type PolicyConfig = Pick<Settings, 'source_approvals' | 'source_policies'>
export type AppleSource = Settings['source_approvals'][number]['source']
export type MetadataPermit = {
  status: 'allowed' | 'conditional'
  scope: 'reviewed_metadata' | 'discovery_fields'
  evidence: string
}

// Old approvals covered internal metadata. They never granted rights to documents or publication.
export function sourceDecision(config: PolicyConfig, id: AppleSource, action: 'api_access' | 'app_discovery' = 'app_discovery') {
  const policy = config.source_policies?.find(p => p.source_id === id)
  const legacy = config.source_approvals.find(p => p.source === id)
  const access = policy?.access_status ?? (legacy ? 'allowed' : 'unverified')
  const discovery = policy?.discovery_status ?? (legacy ? 'allowed' : 'unverified')
  const retention = policy?.metadata_retention_status ?? (legacy ? 'allowed' : 'unverified')
  const evidence = policy?.evidence_urls[0] ?? legacy?.evidence
  let permit: MetadataPermit | null = null
  if (retention === 'conditional' && policy?.metadata_scope === 'discovery_fields' && evidence)
    permit = { status: 'conditional', scope: 'discovery_fields', evidence }
  if (retention === 'allowed' && evidence)
    permit = { status: 'allowed', scope: policy?.metadata_scope ?? 'reviewed_metadata', evidence }
  const denied = access !== 'allowed' ? access : action === 'app_discovery' && discovery !== 'allowed' ? discovery : null
  const reason = denied
    ? policy && (denied === 'restricted' || denied === 'unavailable')
      ? policy.reason
      : id === 'apple-rss' || id === 'apple-legacy-rss'
        ? 'chart_source_permission_unverified'
        : 'discovery_source_not_approved'
    : null
  const retentionReason = permit ? null : retention === 'restricted' || retention === 'unavailable'
    ? 'metadata_retention_restricted' : 'metadata_retention_unverified'
  return {
    access, discovery, retention, permit, reason, retentionReason,
    websiteDiscovery: policy?.website_discovery_status ?? 'unverified',
    documentRetention: policy?.document_retention_status ?? 'unverified',
    publication: policy?.publication_status ?? 'unverified'
  }
}

export function chartSource(c: Chart) {
  if (c.category === 'kids') return null
  return c.category === 'all-apps' ? 'apple-rss' : 'apple-legacy-rss'
}
export function chartSourceDecision(config: PolicyConfig, c: Chart) {
  const id = chartSource(c)
  if (!id) return { id, available: false, reason: 'kids_chart_requires_licensed_import' }
  const decision = sourceDecision(config, id)
  return {
    id,
    available: !decision.reason,
    reason: decision.reason ?? decision.retentionReason
  }
}
export function chartReview(config: PolicyConfig, c: Chart) {
  const id = chartSource(c)
  return hash(JSON.stringify([id, config.source_policies?.find(s => s.source_id === id),
    config.source_approvals.find(s => s.source === id)]))
}
export function snapshotRestriction(config: PolicyConfig, snapshot: Snapshot) {
  if (snapshot.source !== 'apple-rss' && snapshot.source !== 'apple-legacy-rss') return null
  const decision = sourceDecision(config, snapshot.source)
  if (decision.retention === 'restricted' || decision.retention === 'unavailable') return 'metadata_retention_restricted'
  return snapshot.metadata_retention_status === 'conditional' && !decision.permit ? 'metadata_retention_unverified' : null
}

// The local discovery record contains catalog facts and attributed locators. Raw descriptions,
// promotional material and future API fields require a separately reviewed scope.
export function retainMetadata(m: Metadata, permit: MetadataPermit): Metadata {
  if (permit.scope === 'reviewed_metadata') return m
  return metadataSchema.parse({
    platform: m.platform, app_id: m.app_id, storefront: m.storefront, app_store_url: m.app_store_url,
    app_name: m.app_name, bundle_id: m.bundle_id, developer_id: m.developer_id,
    developer_name: m.developer_name, seller_name: m.seller_name, developer_store_url: m.developer_store_url,
    seller_website_url: m.seller_website_url ?? null,
    primary_category: m.primary_category, primary_category_id: m.primary_category_id,
    category_ids: m.category_ids, categories: m.categories, supported_devices: m.supported_devices ?? null,
    supported_languages: m.supported_languages, version: m.version, release_date: m.release_date,
    current_version_release_date: m.current_version_release_date, source_url: m.source_url,
    source_type: m.source_type, collected_at: m.collected_at, metadata_status: m.metadata_status
  })
}

type Site = Settings['website_permissions'][number]
export function coversSite(site: Site, target: string) {
  if (site.url === target) return true
  if (!site.scope || site.scope === 'url') return false
  const base = new URL(site.url), url = new URL(target)
  if (url.origin !== base.origin) return false
  if (site.scope === 'origin') return true
  // Reject ambiguous encoded separators and dot segments in a scoped grant.
  if (/%(?:2f|5c|25)/i.test(url.pathname)) return false
  const path = base.pathname.replace(/\/$/, '')
  return url.pathname === path || url.pathname.startsWith(path + '/')
}
export function fetchDenied(url: string, restricted: SourceAccess[] = []) {
  return restricted.some(r => r.url === url && !r.allow_fetch)
}
export function discoveryDenied(url: string, sites: Site[], restricted: SourceAccess[] = []) {
  return fetchDenied(url, restricted) ||
    sites.some(s => !s.allow_discovery && coversSite(s, url))
}
// A fetch-only grant may be inspected. Retention must cover the original and final URL.
export function documentGrant(url: string, resolved: string, grants: Permission[], restricted: SourceAccess[] = []) {
  if (restricted.some(r => r.url === url || r.url === resolved)) return undefined
  return grants.find(g => g.url === url && (resolved === url || g.redirects.includes(resolved)))
}
export function websiteAccess(url: string, sites: Site[], restricted: SourceAccess[] = []) {
  if (discoveryDenied(url, sites, restricted)) throw new Issue('source_permission_denied')
  const grant = sites.find(s => s.allow_discovery && coversSite(s, url))
  if (!grant) throw new Issue('website_permission_unverified')
  return grant
}
