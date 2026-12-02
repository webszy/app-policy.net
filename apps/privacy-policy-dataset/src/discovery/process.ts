import { canonical, Issue, type Permission, type SourceAccess } from '../model.ts'
import { fetchLegal } from '../fetcher/legal.ts'
import { Network, withStorefront } from '../network.ts'
import type { LegalText } from '../extractor/legal.ts'
import { addLink, discoverLinks, explore, isDocument, legalField, metadataLinks } from './links.ts'
import {
  currentObservations,
  versionRef,
  recordSchema,
  regionKey,
  standardEula,
  type AppRecord,
  type LinkField,
  type Metadata,
  type Problem
} from '../validators/legal.ts'
import { Dataset } from '../storage/legal.ts'
import type { ChartAdapter } from '../sources/apple/charts.ts'
import type { ImportedApp } from '../sources/import.ts'
import type { ExploreOptions } from './links.ts'

export type RunOptions = Pick<ExploreOptions, 'maxDepth' | 'maxPages' | 'sites'> & {
  network: Network
  adapter: ChartAdapter
  metadataRights?: string
  grants: Permission[]
  restricted?: SourceAccess[]
  browser: boolean
  checks: Map<string, Promise<void>>
}
export function seed(store: Dataset, metadata: Metadata) {
  return structuredClone(
    store.apps.get(regionKey(metadata)) ??
      recordSchema.parse({ ...metadata, created_at: new Date().toISOString() })
  )
}
export async function importApp(store: Dataset, input: ImportedApp) {
  const app = seed(store, input.metadata),
    before = JSON.stringify(app)
  for (const [k, v] of Object.entries(input.metadata))
    if (v !== null && k !== 'metadata_status') Object.assign(app, { [k]: v })
  app.metadata_status = 'success'
  app.problems = app.problems.filter((p) => p.stage !== 'metadata')
  app.document_language = input.document_language ?? app.document_language
  app.metadata_evidence = [
    ...new Set([...app.metadata_evidence, input.metadata.source_url!, ...input.metadata_evidence])
  ]
  app.metadata_rights = [...new Set([...app.metadata_rights, input.rights_evidence])]
  for (const l of input.links) {
    addLink(app, l.field, l.original_url, l.discovered_from, l.discovery_method, l.discovered_at)
    if (l.resolved_url)
      app.links.find(
        (x) =>
          x.original_url === l.original_url &&
          x.field === l.field &&
          x.discovered_from === l.discovered_from &&
          x.discovery_method === l.discovery_method
      )!.resolved_url = l.resolved_url
  }
  metadataLinks(app, 'import')
  if (before !== JSON.stringify(app)) {
    app.finished_at = null
    app.collected_at ??= app.created_at
    await store.saveApp(app)
  }
  return app
}
const blocked =
  /requires_licensed_import|permission|not_reviewed|not_approved|robots|archiving_restricted|access_restricted|http_(?:401|403|451)|non_public_address|insecure_redirect|license_changed/
export function issueStatus(e: unknown): { reason: string; status: Problem['status'] } {
  if (!(e instanceof Issue)) return { reason: 'processing_error', status: 'failed' }
  return {
    reason: e.code,
    status: blocked.test(e.code)
      ? 'blocked'
      : e.code === 'http_404' || e.code === 'http_410'
        ? 'not_found'
        : e.status
  }
}
const success = (s: string) => s === 'success' || s === 'duplicate'
export const explicitlyAdoptsAppleEula = (body: string) =>
  /\b(?:governed by|subject to|uses?)\s+(?:the\s+)?apple[’']s\s+standard\s+(?:eula|end[ -]user licen[cs]e agreement)\b/i.test(
    body
  )
type Mode = 'run' | 'retry' | 'refresh'
export async function processRegion(store: Dataset, app: AppRecord, o: RunOptions, mode: Mode = 'run') {
  return withStorefront(app.storefront, async () => {
    if (mode === 'run' && app.finished_at && !app.operation) return app
    const operation = app.operation ?? { mode, completed_urls: [] }
    app.operation = operation
    mode = operation.mode
    app.finished_at = null
    if (!success(app.metadata_status)) app.metadata_status = 'running'
    await store.saveApp(app)
    const oldProblems = [...app.problems]
    function clear(stage: Problem['stage'], url: string | null, field: LinkField | null) {
      app.problems = app.problems.filter((p) => !(p.stage === stage && p.url === url && p.field === field))
    }
    function fail(stage: Problem['stage'], field: LinkField | null, url: string | null, error: unknown) {
      const issue = issueStatus(error),
        old = oldProblems.find((p) => p.stage === stage && p.url === url && p.field === field)
      clear(stage, url, field)
      app.problems.push({
        stage,
        url,
        field,
        document_type:
          stage === 'document'
            ? issue.status === 'needs_review'
              ? 'unknown'
              : ((Object.entries(legalField).find(
                  ([, f]) => f === field
                )?.[0] as LegalText['document_type']) ?? 'unknown')
            : null,
        ...issue,
        attempts: (old?.attempts ?? 0) + 1,
        at: new Date().toISOString()
      })
      return issue.status
    }
    if (!success(app.metadata_status)) {
      try {
        const meta = await o.adapter.metadata(app.app_id, app.storefront)
        if (regionKey(meta) !== regionKey(app)) throw new Issue('metadata_identity_mismatch')
        for (const [k, v] of Object.entries(meta)) if (v !== null) Object.assign(app, { [k]: v })
        app.metadata_status = 'success'
        if (o.metadataRights && !app.metadata_rights.includes(o.metadataRights))
          app.metadata_rights.push(o.metadataRights)
        if (meta.source_url) app.metadata_evidence = [...new Set([...app.metadata_evidence, meta.source_url])]
        clear('metadata', null, null)
        metadataLinks(app, 'lookup')
      } catch (e) {
        app.metadata_status = fail('metadata', null, null, e)
        metadataLinks(app, 'import')
      }
    }
    await store.saveApp(app)
    const trusted = new Set([...o.grants.map((g) => g.url), ...o.sites.map((g) => g.url)])
    const direct = new Set(
      app.links
        .filter((l) => ['import', 'description', 'lookup', 'explicit_reference'].includes(l.discovery_method))
        .map((l) => canonical(l.original_url))
    )
    let exploration = { visited: new Set<string>(), depths: new Map<string, number>() }
    const termsKnown = app.links.some((l) =>
      ['terms_of_service_url', 'terms_of_use_url', 'user_agreement_url'].includes(l.field)
    )
    if (mode !== 'refresh' && (!termsKnown || !app.privacy_policy_url)) {
      app.problems = app.problems.filter((p) => p.stage !== 'website')
      exploration = await explore(app, { ...o, trusted }, (field, url, e) => fail('website', field, url, e))
    }
    app.website_status = app.links.some((l) => ['app_website_url', 'developer_website_url'].includes(l.field))
      ? 'success'
      : 'not_found'
    const seen = new Set<string>()
    for (const l of app.links) {
      if (
        !isDocument(l.field) &&
        !(l.field === 'legal_url' && o.grants.some((g) => g.url === canonical(l.original_url)))
      )
        continue
      const url = canonical(l.original_url)
      if (seen.has(url) || operation.completed_urls.includes(url)) continue
      if (mode === 'refresh' && !app.observations.some((ob) => ob.source_url === url)) continue
      seen.add(url)
      const depth = exploration.depths.get(url) ?? (direct.has(url) ? 0 : 1)
      if (mode !== 'refresh' && !direct.has(url)) {
        if (depth > o.maxDepth || (!exploration.visited.has(url) && exploration.visited.size >= o.maxPages))
          continue
        exploration.visited.add(url)
      }
      if (url === standardEula) {
        l.resolved_url = url
        continue
      }
      if (/\.pdf$/i.test(new URL(url).pathname)) {
        fail('document', l.field, url, new Issue('pdf', 'unsupported'))
        continue
      }
      const existing = app.observations.filter((ob) => ob.source_url === url)
      if (
        mode !== 'refresh' &&
        existing.length &&
        !app.problems.some((p) => p.url === url && p.stage === 'document')
      )
        continue
      let extracted: { docs: LegalText[]; url: string; grant: Permission }
      try {
        const grant = o.grants.find((g) => g.url === url)
        if (!grant) throw new Issue('document_permission_unverified')
        const { page, docs } = await fetchLegal(grant, app.document_language, o)
        const expected = app.links
          .filter((link) => isDocument(link.field) && canonical(link.original_url) === url)
          .map((link) => link.field)
        if (
          l.field !== 'legal_url' &&
          !docs.some((d) => d.included_types.some((t) => expected.includes(legalField[t]!)))
        )
          throw new Issue('document_link_type_mismatch')
        if (
          depth < o.maxDepth &&
          exploration.visited.size < o.maxPages &&
          docs.some((d) => d.included_types.includes('privacy_policy'))
        ) {
          const before = app.links.length
          discoverLinks(app, page, 'privacy', trusted)
          for (const link of app.links.slice(before))
            exploration.depths.set(canonical(link.original_url), depth + 1)
        }
        if (docs.some((d) => explicitlyAdoptsAppleEula(d.body)))
          addLink(app, 'eula_url', standardEula, page.url, 'explicit_reference')
        extracted = { docs, url: page.url, grant }
      } catch (e) {
        fail('document', l.field, url, e)
        operation.completed_urls.push(url)
        await store.saveApp(app)
        continue
      }
      for (const link of app.links.filter((x) => canonical(x.original_url) === url))
        link.resolved_url = extracted.url
      for (const d of extracted.docs)
        for (const type of d.included_types) {
          const field = legalField[type]
          if (field && !app[field]) addLink(app, field, url, extracted.url, 'explicit_reference')
        }
      for (const p of [...app.problems])
        if (p.stage === 'document' && p.url === url) clear(p.stage, p.url, p.field)
      app.current_documents = currentObservations(app)
        .filter((ob) => ob.source_url !== url)
        .map(versionRef)
      const saved = extracted.docs.map((d) => store.accept(app, url, extracted.url, d, extracted.grant))
      operation.completed_urls.push(url)
      await store.saveApp(app, saved)
    }
    const summarize = (fields: LinkField[]): Problem['status'] => {
      const refs = app.links.filter((l) => fields.includes(l.field))
      const docs = currentObservations(app).filter((d) =>
        d.included_types.some((t) => fields.includes(legalField[t]!))
      )
      if (docs.length)
        return docs.some((d) => store.docs.get(d.content_hash)?.collected_at === d.collected_at)
          ? 'success'
          : 'duplicate'
      if (refs.some((l) => canonical(l.original_url) === standardEula)) return 'success'
      return (
        app.problems.find((p) => p.field && fields.includes(p.field))?.status ??
        app.problems.find((p) => p.stage === 'website' && p.status === 'blocked')?.status ??
        'not_found'
      )
    }
    app.privacy_policy_status = summarize(['privacy_policy_url'])
    app.terms_status = summarize(['terms_of_service_url', 'terms_of_use_url', 'user_agreement_url'])
    app.eula_status = summarize(['eula_url'])
    app.operation = null
    app.finished_at = new Date().toISOString()
    await store.saveApp(app)
    return app
  })
}
