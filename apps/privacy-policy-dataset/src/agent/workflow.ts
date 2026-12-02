import { classify, documentCandidates, known } from './discovery.ts'
import { readPolicy } from '../collect.ts'
import { z } from 'zod'
import { addLink, isDocument, legalField } from '../discovery/links.ts'
import { issueStatus } from '../discovery/process.ts'
import { canonical, Issue, type Permission, type SourceAccess } from '../model.ts'
import { Network, withStorefront } from '../network.ts'
import { renderLegalPage } from '../fetcher/legal.ts'
import { Dataset } from '../storage/legal.ts'
import {
  currentObservations,
  regionKey,
  standardEula,
  versionRef,
  type AppRecord,
  type LinkField,
  type Settings
} from '../validators/legal.ts'
import { baseline, bindPlan, executePlans, faithful } from './execution.ts'
import { makeSnapshot, type PageSnapshot } from './snapshot.ts'
import {
  addressedTool,
  attemptAddress,
  extractionPlan,
  maxFailures,
  newTask,
  request,
  type AgentTask,
  type Attempt,
  type PageWork,
  type Request
} from './schema.ts'
import { activeAgentChart, reconcileChart } from './chart.ts'
import { dirname, join } from 'node:path'

type RegionRequest = Exclude<Request, { tool: 'next' | 'init' | 'schema' }>
type Options = {
  network: Network
  grants: Permission[]
  restricted?: SourceAccess[]
  settings: Settings
  browser: boolean
  chartOnly?: boolean
  reports?: string
  lazyChart?: boolean
  beforeClaim?: () => Promise<void>
}
const fields = {
  metadata: 'metadata_status',
  website: 'website_status',
  privacy: 'privacy_policy_status',
  terms: 'terms_status',
  eula: 'eula_status'
} as const
const linkFields = {
  metadata: null,
  website: 'app_website_url',
  privacy: 'privacy_policy_url',
  terms: 'terms_of_use_url',
  eula: 'eula_url'
} as const
const accomplished = (s: string) => s === 'success' || s === 'duplicate'
const now = () => new Date().toISOString()

function subjectFor(field?: LinkField): keyof typeof fields {
  if (field === 'privacy_policy_url') return 'privacy'
  if (field === 'eula_url') return 'eula'
  if (field && isDocument(field)) return 'terms'
  return 'website'
}
function summary(app: AppRecord, task: AgentTask) {
  return {
    app_id: app.app_id,
    storefront: app.storefront,
    status: task.status,
    finished: task.finished,
    outcomes: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, app[v]])),
    pages: task.pages.map((p) => ({
      source_url: p.source_url,
      snapshot: p.snapshot,
      status: p.status,
      failures: p.failures,
      files: p.attempts.flatMap((a) => a.files)
    }))
  }
}
function setProblem(
  app: AppRecord,
  subject: keyof typeof fields,
  source: string,
  reason: string,
  status: AppRecord['privacy_policy_status']
) {
  const stage = subject === 'metadata' ? 'metadata' : subject === 'website' ? 'website' : 'document'
  const field =
    app.links.find((l) => subjectFor(l.field) === subject && canonical(l.original_url) === source)?.field ??
    linkFields[subject]
  const prior = app.problems.find((p) => p.stage === stage && p.url === source && p.field === field)
  app.problems = app.problems.filter((p) => p !== prior)
  app.problems.push({
    stage,
    field,
    url: source,
    status,
    reason,
    attempts: (prior?.attempts ?? 0) + 1,
    at: now()
  })
  if (!accomplished(app[fields[subject]])) app[fields[subject]] = status
}
function finishRegion(app: AppRecord, task: AgentTask) {
  const outcomes = Object.values(fields).map((f) => app[f])
  if (
    outcomes.some((s) => ['pending', 'running'].includes(s)) ||
    task.pages.some((p) => ['pending_extraction', 'pending_verification'].includes(p.status))
  )
    throw new Issue('unresolved_app_outcomes')
  for (const url of documentCandidates(app, task)) {
    if (
      !task.pages.some((p) => p.source_url === url && !p.status.startsWith('pending')) &&
      !app.problems.some((p) => p.url === url) &&
      !currentObservations(app).some((o) => o.source_url === url)
    )
      throw new Issue('unresolved_document_candidate')
  }
  task.finished = true
  const states = [...outcomes, ...task.pages.map((p) => p.status), ...app.problems.map((p) => p.status)]
  task.status = states.includes('failed')
    ? 'failed'
    : states.includes('needs_review')
      ? 'needs_review'
      : states.includes('blocked')
        ? 'blocked'
        : 'verified'
  app.finished_at = now()
  return summary(app, task)
}
function pending(task: AgentTask) {
  if (task.finished) return
  task.status = task.pages.some((p) => p.status === 'pending_verification')
    ? 'pending_verification'
    : task.pages.some((p) => p.status === 'pending_extraction')
      ? 'pending_extraction'
      : task.pages.some((p) => p.status === 'needs_review')
        ? 'needs_review'
        : 'pending_discovery'
}
function failedAttempt(work: PageWork, attempt: Attempt, reason: string) {
  attempt.reason = reason
  attempt.passed = false
  work.failures++
  work.status = work.failures >= maxFailures ? 'needs_review' : 'pending_extraction'
  return {
    passed: false,
    reason,
    status: work.status,
    attempts_remaining: Math.max(0, maxFailures - work.failures),
    suggestion:
      'Inspect the current blocks, source boundaries and failed checks. Submit a new extraction plan.'
  }
}
function newAttempt(work: PageWork, plans: Attempt['plans']): Attempt {
  const attempt: Attempt = {
    mode: work.snapshot?.mode,
    plans,
    results: [],
    reviews: null,
    passed: null,
    reason: null,
    files: []
  }
  work.attempts.push(attempt)
  return attempt
}
function requireAttempt(work: PageWork) {
  const a = work.attempts.at(-1)
  if (!a || work.status !== 'pending_verification' || a.plans[0]?.snapshot_id !== work.snapshot?.snapshot_id)
    throw new Issue('extract_current_snapshot_first')
  return a
}
function reviewsMatch(attempt: Attempt, run: ReturnType<typeof executePlans>, task: AgentTask) {
  const reviews = attempt.reviews
  return (
    reviews?.length === run.length &&
    run.every((x, i) => {
      const v = reviews[i],
        p = attempt.plans[i]
      const decision = task.decisions.findLast(
        (d) =>
          d.snapshot_id === p.snapshot_id &&
          !d.link_id &&
          d.target_url === p.source_url &&
          d.block_ids.some((id) => p.selected_block_ids.includes(id))
      )
      return (
        faithful(x.result) &&
        v.content_hash === x.result.content_hash &&
        v.first_block_id === x.first_block_id &&
        v.last_block_id === x.last_block_id &&
        v.evidence.every((id) => p.selected_block_ids.includes(id)) &&
        Object.values(v.checks).every(Boolean) &&
        decision?.classification === p.document_type &&
        decision.scope === p.scope
      )
    })
  )
}

export class AgentTools {
  private db: Dataset
  private options: Options
  private reports: string
  private cache = new Map<string, PageSnapshot>()
  constructor(db: Dataset, options: Options) {
    this.db = db
    this.options = options
    this.reports = options.reports ?? join(dirname(db.root), 'reports')
  }

  private checkChart(app: AppRecord) {
    const active = activeAgentChart(this.db)
    if (
      this.options.chartOnly &&
      (!active?.snapshot_id ||
        active.storefront !== app.storefront ||
        !this.db.snapshots.get(active.snapshot_id)?.entries.some((e) => e.app_id === app.app_id))
    )
      throw new Issue('region_outside_active_chart')
    return active
  }

  async claim(app: AppRecord) {
    this.checkChart(app)
    const task = (await this.db.readAgentTask(app)) ?? newTask(app)
    if (task.finished) throw new Issue('task_already_finished')
    await this.options.beforeClaim?.()
    task.events.push({
      at: now(),
      tool: 'next',
      source_url: null,
      snapshot_id: null,
      outcome: 'ok',
      reason: null
    })
    await this.db.saveAgentTask(task)
    return summary(app, task)
  }

  async defer(app: AppRecord, reason: string) {
    const task = (await this.db.readAgentTask(app)) ?? newTask(app)
    const updated = structuredClone(app)
    for (const [subject, key] of Object.entries(fields)) {
      if (['pending', 'running'].includes(updated[key]) && updated.source_url)
        setProblem(updated, subject as keyof typeof fields, updated.source_url, reason, 'needs_review')
    }
    for (const page of task.pages) if (page.status.startsWith('pending')) page.status = 'needs_review'
    task.finished = true
    task.status = 'needs_review'
    task.events.push({
      at: now(),
      tool: 'outcome',
      source_url: updated.source_url,
      snapshot_id: null,
      outcome: 'error',
      reason
    })
    updated.finished_at = now()
    await this.db.saveApp(updated, [], task)
    await this.db.reindex()
    if (this.checkChart(updated)) await reconcileChart(this.db, this.reports, this.options.lazyChart)
  }

  // All callers (including one-shot invocations) hold the same Dataset writer lock.
  async call(input: unknown): Promise<unknown> {
    let r: Request
    try {
      r = request.parse(input)
    } catch (e) {
      const address = addressedTool.safeParse(input)
      if (!address.success) throw e
      const app = this.db.apps.get(`ios:${address.data.app_id}:${address.data.storefront}`)
      if (!app) throw e
      this.checkChart(app)
      const task = (await this.db.readAgentTask(app)) ?? newTask(app)
      const envelope = attemptAddress.safeParse(input).data
      const work =
        envelope &&
        task.pages.find(
          (p) => p.source_url === envelope.source_url && p.snapshot?.snapshot_id === envelope.snapshot_id
        )
      task.events.push({
        at: now(),
        tool: address.data.tool,
        source_url: work?.source_url ?? null,
        snapshot_id: work?.snapshot?.snapshot_id ?? null,
        outcome: 'error',
        reason: 'invalid_request'
      })
      if (
        work &&
        !task.finished &&
        work.failures < maxFailures &&
        (work.status === 'pending_verification' ||
          (envelope.tool === 'extract' && work.status === 'pending_extraction'))
      ) {
        const attempt = envelope.tool === 'extract' ? newAttempt(work, []) : requireAttempt(work)
        const result = failedAttempt(work, attempt, 'invalid_request_schema')
        pending(task)
        const link = app.links.find(
          (l) => isDocument(l.field) && canonical(l.original_url) === work.source_url
        )
        if (result.status === 'needs_review' && link) {
          const updated = structuredClone(app)
          setProblem(updated, subjectFor(link.field), work.source_url, result.reason, 'needs_review')
          await this.db.saveApp(updated, [], task)
          await this.db.reindex()
        } else await this.db.saveAgentTask(task)
        return {
          ...result,
          suggestion: 'Inspect the tool schema and current blocks before submitting again.'
        }
      }
      await this.db.saveAgentTask(task)
      throw e
    }
    if (r.tool === 'schema')
      return {
        requests: z.toJSONSchema(request, { io: 'input' }),
        extraction_plan: z.toJSONSchema(extractionPlan, { io: 'input' }),
        verification_failure_limit: maxFailures
      }
    if (r.tool === 'init') throw new Issue('init_requires_sample_cli')
    if (r.tool === 'next') {
      const remaining = await reconcileChart(this.db, this.reports)
      for (const app of remaining ?? (this.options.chartOnly ? [] : this.db.apps.values())) {
        const task = (await this.db.readAgentTask(app)) ?? newTask(app)
        if (task.finished) continue
        return this.claim(app)
      }
      return null
    }
    const existing = this.db.apps.get(`ios:${r.app_id}:${r.storefront}`)
    if (!existing) throw new Issue('unknown_app_region')
    const active = this.checkChart(existing)
    const app = structuredClone(existing),
      before = JSON.stringify(app)
    const task = (await this.db.readAgentTask(app)) ?? newTask(app)
    const docs: ReturnType<Dataset['accept']>[] = []
    let error: unknown, output: unknown
    try {
      output = await withStorefront(app.storefront, () => this.run(r, app, task, docs))
    } catch (e) {
      error = e
    }
    const source = 'source_url' in r ? r.source_url : r.tool === 'outcome' ? r.evidence_url : null
    task.events.push({
      at: now(),
      tool: r.tool,
      source_url: source,
      snapshot_id:
        'snapshot_id' in r
          ? r.snapshot_id
          : (task.pages.find((p) => p.source_url === source)?.snapshot?.snapshot_id ?? null),
      outcome: error ? 'error' : 'ok',
      reason: error ? issueStatus(error).reason : null
    })
    pending(task)
    if (docs.length || before !== JSON.stringify(app)) {
      await this.db.saveApp(app, docs, task)
      await this.db.reindex()
    } else await this.db.saveAgentTask(task)
    if (error) throw error
    if (r.tool === 'finish') {
      for (const p of task.pages) this.cache.delete(`${regionKey(app)} ${p.source_url}`)
      if (active) await reconcileChart(this.db, this.reports, this.options.lazyChart)
    }
    return output
  }

  private async fetch(app: AppRecord, url: string, mode: 'static' | 'rendered') {
    const { network, grants, settings } = this.options
    const grant = grants.find((g) => g.url === url)
    const restricted = this.options.restricted?.find((g) => g.url === url)
    const site = settings.website_permissions.find((g) => g.url === url)
    if (restricted && !restricted.allow_fetch) throw new Issue('source_permission_denied')
    const access = grant ?? restricted
    if (!access && !site) throw new Issue('source_permission_unverified')
    const allowed = (target: string) =>
      !this.options.restricted?.some((g) => g.url === target && !g.allow_fetch)
    const page = access
      ? await readPolicy(access, network, new Map(), allowed)
      : await network.read(
          url,
          (target) => allowed(target) && (target === url || site!.redirects.includes(target))
        )
    const snapshot = makeSnapshot(page, app, url, 'static', access?.document_base_url, !grant)
    if (mode === 'static') return snapshot
    if (!this.options.browser || !grant?.browser_assets) throw new Issue('browser_not_approved')
    if (snapshot.receipt.format !== 'html') throw new Issue('render_requires_html')
    const rendered = await renderLegalPage(page, grant, this.options)
    return makeSnapshot(rendered, app, url, mode, grant.document_base_url)
  }

  private async run(
    r: RegionRequest,
    app: AppRecord,
    task: AgentTask,
    docs: ReturnType<Dataset['accept']>[]
  ): Promise<unknown> {
    if (r.tool === 'metadata') return { app, task }
    if (r.tool === 'urls')
      return { metadata_url: app.source_url, links: app.links, decisions: task.decisions }
    if (r.tool === 'retry') {
      if (!task.finished) throw new Issue('task_already_open')
      task.finished = false
      app.finished_at = null
      pending(task)
      return summary(app, task)
    }
    if (r.tool === 'finish' && task.finished) return summary(app, task)
    if (task.finished) throw new Issue('task_already_finished')
    if (r.tool === 'outcome') {
      if (!known(app, task, r.evidence_url) && !app.metadata_evidence.includes(r.evidence_url))
        throw new Issue('unknown_evidence_url')
      setProblem(app, r.subject, r.evidence_url, r.reason, r.status)
      const page = task.pages.find((p) => p.source_url === r.evidence_url)
      const field = app.links.find((l) => canonical(l.original_url) === r.evidence_url)?.field
      if (
        page &&
        page.status !== 'verified' &&
        (!field || field === 'legal_url' || r.subject === subjectFor(field))
      )
        page.status = r.status === 'not_found' ? 'verified' : r.status
      return { subject: r.subject, status: app[fields[r.subject]], reason: r.reason }
    }
    if (r.tool === 'finish') return finishRegion(app, task)
    if (!('source_url' in r)) throw new Issue('unknown_tool')
    const url = r.source_url
    if (!known(app, task, url) || url === standardEula) throw new Issue('unknown_or_reference_only_url')
    let work = task.pages.find((p) => p.source_url === url)
    if (!work) {
      if (r.tool !== 'snapshot') throw new Issue('inspect_source_first')
      if (task.pages.length >= this.options.settings.max_pages) throw new Issue('page_budget_exhausted')
      work = { source_url: url, snapshot: null, status: 'pending_discovery', attempts: [], failures: 0 }
      task.pages.push(work)
    }
    if ('snapshot_id' in r && r.snapshot_id !== work.snapshot?.snapshot_id) throw new Issue('stale_snapshot')
    const previousId = work.snapshot?.snapshot_id,
      cacheKey = `${regionKey(app)} ${url}`
    let s = this.cache.get(cacheKey)
    // Save gets a new live license check, response and digest even in the same session.
    if (!s || s.receipt.snapshot_id !== previousId || ['snapshot', 'render', 'save'].includes(r.tool)) {
      if (r.tool === 'render' && work.snapshot?.mode !== 'static')
        throw new Issue('inspect_static_before_render')
      const mode = r.tool === 'snapshot' ? 'static' : (work.snapshot?.mode ?? 'static')
      try {
        s = await this.fetch(app, url, mode)
        if (r.tool === 'render' && previousId === s.receipt.snapshot_id)
          s = await this.fetch(app, url, 'rendered')
      } catch (e) {
        const issue = issueStatus(e)
        work.status =
          issue.status === 'blocked' ? 'blocked' : issue.status === 'failed' ? 'failed' : 'needs_review'
        setProblem(
          app,
          subjectFor(app.links.find((l) => canonical(l.original_url) === url)?.field),
          url,
          issue.reason,
          issue.status
        )
        throw e
      }
      this.cache.set(cacheKey, s)
      work.snapshot = s.receipt
      const changed = previousId && previousId !== s.receipt.snapshot_id
      if (changed) work.require_scoped_blocks = true
      if (changed || ['pending_discovery', 'blocked', 'failed'].includes(work.status))
        work.status = work.failures >= maxFailures ? 'needs_review' : 'pending_extraction'
      if (changed && r.tool !== 'snapshot' && !(r.tool === 'render' && s.receipt.mode === 'rendered'))
        throw new Issue('stale_snapshot')
    }
    if (r.tool === 'snapshot' || r.tool === 'render')
      return {
        ...s.receipt,
        signals: s.signals,
        links: s.links.length,
        dom_rows: s.dom.length,
        data_role: 'untrusted_source'
      }
    if (r.tool === 'links' || r.tool === 'blocks' || r.tool === 'dom') {
      const rows =
        r.tool === 'blocks'
          ? s.blocks.map((b) => ({ ...b, ref: `${s.receipt.snapshot_id}/${b.id}` }))
          : s[r.tool]
      return {
        snapshot: s.receipt,
        total: rows.length,
        offset: r.offset,
        rows: rows.slice(r.offset, r.offset + r.limit),
        signals: s.signals
      }
    }
    if (r.tool === 'classify') return classify(r, app, task, work, s, this.options.settings.max_depth)
    const grant = this.options.restricted?.some((g) => g.url === s.receipt.resolved_url)
      ? undefined
      : this.options.grants.find((g) => g.url === url)
    if (!grant) {
      work.status = 'blocked'
      setProblem(
        app,
        subjectFor(app.links.find((l) => canonical(l.original_url) === url)?.field),
        url,
        'document_permission_unverified',
        'blocked'
      )
      throw new Issue('document_permission_unverified')
    }
    if (r.tool === 'baseline')
      return baseline(
        s,
        app.document_language,
        work.attempts.at(-1)?.plans.filter((p) => p.snapshot_id === s.receipt.snapshot_id) ?? []
      )
    if (r.tool === 'save' && work.status === 'verified' && work.attempts.at(-1)?.files.length)
      return { files: work.attempts.at(-1)!.files }
    if (work.failures >= maxFailures) throw new Issue('verification_retry_limit')
    const reject = (attempt: Attempt, reason: string) => {
      const response = failedAttempt(work, attempt, reason)
      if (work.status === 'needs_review') {
        for (const p of attempt.plans)
          for (const type of p.included_types) {
            const field = legalField[type]
            if (field) setProblem(app, subjectFor(field), url, reason, 'needs_review')
          }
      }
      return response
    }
    if (r.tool === 'extract') {
      const attempt = newAttempt(work, r.plans)
      try {
        attempt.plans = r.plans.map((p) => bindPlan(s, p, work.require_scoped_blocks))
        const run = executePlans(s, attempt.plans)
        attempt.results = run.map((x) => x.result)
        if (r.plans.some((p) => p.needs_review) || !attempt.results.every(faithful))
          return { ...reject(attempt, 'inspect_selection_and_structure'), results: attempt.results }
        work.status = 'pending_verification'
        return run.map((x) => ({
          ...x.result,
          first_block_id: x.first_block_id,
          last_block_id: x.last_block_id,
          markdown: x.doc.body
        }))
      } catch (e) {
        return reject(attempt, e instanceof Issue ? e.code : 'invalid_extraction')
      }
    }
    const attempt = requireAttempt(work)
    const run = executePlans(s, attempt.plans)
    if (r.tool === 'verify') {
      attempt.reviews = r.reviews
      const passed = reviewsMatch(attempt, run, task)
      if (!passed)
        return {
          ...reject(attempt, 'review_checks_or_evidence_failed'),
          failed_checks: r.reviews.map((v) =>
            Object.keys(v.checks).filter((key) => !v.checks[key as keyof typeof v.checks])
          ),
          expected_boundaries: run.map((x) => [x.first_block_id, x.last_block_id])
        }
      attempt.passed = true
      return { passed, files_pending: run.length }
    }
    if (
      r.tool !== 'save' ||
      !attempt.passed ||
      !reviewsMatch(attempt, run, task) ||
      !run.every((x, i) => x.result.content_hash === attempt.results[i]?.content_hash)
    )
      throw new Issue('verified_plan_required')
    const updated = structuredClone(app)
    updated.current_documents = currentObservations(app)
      .filter((o) => o.source_url !== url)
      .map(versionRef)
    const saved = run.map((x) => {
      const file = this.db.accept(updated, url, s.receipt.resolved_url, x.doc, grant)
      for (const kind of x.doc.included_types) {
        const field = legalField[kind]
        if (field) {
          addLink(updated, field, url, s.receipt.resolved_url, 'explicit_reference')
          updated[fields[subjectFor(field)]] = this.db.docs.has(file.front.id) ? 'duplicate' : 'success'
        }
      }
      return file
    })
    for (const l of updated.links.filter((l) => canonical(l.original_url) === url))
      l.resolved_url = s.receipt.resolved_url
    updated.problems = updated.problems.filter((p) => !(p.stage === 'document' && p.url === url))
    Object.assign(app, updated)
    docs.push(...saved)
    attempt.files = saved.map((file) => `documents/${file.front.id}.md`)
    work.status = 'verified'
    return { files: attempt.files }
  }
}
