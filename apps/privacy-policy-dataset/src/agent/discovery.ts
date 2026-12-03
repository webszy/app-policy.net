import { addLink, isDocument } from '../discovery/links.ts'
import { explicitlyAdoptsAppleEula } from '../discovery/process.ts'
import { canonical, Issue } from '../model.ts'
import { standardEula, type AppRecord, type LinkField } from '../validators/legal.ts'
import type { AgentTask, PageWork, Request } from './schema.ts'
import type { PageSnapshot } from './snapshot.ts'

const classField: Record<AgentTask['decisions'][number]['classification'], LinkField | null> = {
  privacy_policy: 'privacy_policy_url',
  terms_of_service: 'terms_of_service_url',
  terms_of_use: 'terms_of_use_url',
  user_agreement: 'user_agreement_url',
  custom_eula: 'eula_url',
  apple_standard_eula: 'eula_url',
  cookie_policy: 'legal_url',
  refund_policy: 'legal_url',
  subscription_terms: 'legal_url',
  data_processing_agreement: 'legal_url',
  community_guidelines: 'legal_url',
  acceptable_use_policy: 'legal_url',
  legal_directory: 'legal_url',
  legal_candidate: 'legal_url',
  metadata_source: null,
  combined_legal_document: 'legal_url',
  app_website: 'app_website_url',
  developer_website: 'developer_website_url',
  support: 'support_url',
  unrelated: null
}
export function known(app: AppRecord, task: AgentTask, url: string) {
  return (
    app.source_url === url ||
    app.links.some((l) => canonical(l.original_url) === url) ||
    task.decisions.some((d) => d.link_id && d.target_url === url && d.classification !== 'unrelated')
  )
}

export function documentCandidates(app: AppRecord, task: AgentTask) {
  const candidates = new Set(
    app.links
      .filter((l) => isDocument(l.field) || l.field === 'legal_url')
      .map((l) => canonical(l.original_url))
  )
  for (const d of task.decisions) {
    const field = classField[d.classification]
    if (d.link_id && field && (isDocument(field) || field === 'legal_url')) candidates.add(d.target_url)
  }
  candidates.delete(standardEula)
  return candidates
}

export function classify(
  r: Extract<Request, { tool: 'classify' }>,
  app: AppRecord,
  task: AgentTask,
  work: PageWork,
  s: PageSnapshot,
  maxDepth: number
) {
  const url = s.receipt.source_url
  const link = r.link_id ? s.links.find((l) => l.id === r.link_id) : null
  const evidence = s.blocks.filter((b) => r.block_ids.includes(b.id))
  if (evidence.length !== r.block_ids.length || (r.link_id ? !link : !evidence.length))
    throw new Issue('missing_discovery_evidence')
  let target = link?.url ?? url
  const field = classField[r.classification]
  if (r.classification === 'apple_standard_eula') {
    if (
      r.scope === 'unknown' ||
      (link && target !== standardEula) ||
      !explicitlyAdoptsAppleEula(evidence.map((b) => b.text).join('\n'))
    )
      throw new Issue('missing_eula_adoption')
    target = standardEula
  }
  if (
    !link &&
    (field === 'developer_website_url' || field === 'app_website_url') &&
    !app.links.some((l) => (l.field === field || l.field === 'seller_website_url') && canonical(l.original_url) === url) &&
    !task.decisions.some((d) => d.link_id && d.target_url === url && d.classification === r.classification)
  )
    throw new Issue('website_needs_attributed_link')
  if (link && r.classification !== 'unrelated' && !known(app, task, target)) {
    const depths = new Map(
      app.links
        .filter((l) => ['import', 'lookup', 'description'].includes(l.discovery_method))
        .map((l) => [canonical(l.original_url), 0])
    )
    if (app.source_url) depths.set(app.source_url, 0)
    for (const d of task.decisions)
      if (d.link_id && !depths.has(d.target_url))
        depths.set(d.target_url, (depths.get(d.source_url) ?? 0) + 1)
    if ((depths.get(url) ?? 0) + 1 > maxDepth) throw new Issue('discovery_depth_exceeded')
  }
  if (field && r.scope !== 'unknown') {
    addLink(
      app,
      field,
      link?.original_url ?? target,
      s.receipt.resolved_url,
      link ? 'website' : 'explicit_reference'
    )
    if (target === url)
      for (const l of app.links.filter((l) => canonical(l.original_url) === url))
        l.resolved_url = s.receipt.resolved_url
    if ((field === 'developer_website_url' || field === 'app_website_url') && target === url)
      app.website_status = 'success'
    if (r.classification === 'apple_standard_eula') app.eula_status = 'success'
  }
  const decision = {
    snapshot_id: s.receipt.snapshot_id,
    source_url: url,
    target_url: target,
    link_id: r.link_id,
    block_ids: r.block_ids,
    classification: r.classification,
    scope: r.scope,
    basis: r.basis
  }
  task.decisions.push(decision)
  if (
    !link &&
    [
      'support',
      'app_website',
      'developer_website',
      'metadata_source',
      'legal_directory',
      'unrelated'
    ].includes(r.classification) &&
    work.status !== 'pending_verification'
  ) {
    work.status = 'verified'
    app.problems = app.problems.filter((p) => !(p.url === url && p.stage === 'website'))
  }
  return decision
}
