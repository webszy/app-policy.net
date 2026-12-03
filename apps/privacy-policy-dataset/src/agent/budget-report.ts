import { randomUUID } from 'node:crypto'
import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { atomic, optional, report } from '../store.ts'
import { Issue } from '../model.ts'
import type { Dataset } from '../storage/legal.ts'
import { sourceRequests } from '../sources/independent.ts'
import { chartKey, type Chart, type Settings } from '../validators/legal.ts'
import { requiresBudgetPublication, type DispatchPolicy, type Reading } from './budget.ts'
import { chartJobs, queueStatus, type Position } from './budget-queue.ts'
import { CollectionProgress, documentTotals, type RunMetrics } from './progress.ts'
import type { GitPublication } from './publication.ts'
type Run = {
  id: string
  started_at: string
  start_budget: Reading | null
  policy: DispatchPolicy
  baseline: ReturnType<typeof documentTotals>
  claims: { app_id: string; storefront: 'us' | 'cn' }[]
  current: Position | null
  attempted: Record<string, string>
  agent_calls: number
}
type RunResult = RunMetrics &
  ReturnType<typeof queueStatus> & {
    started_at: string
    ended_at: string
    end_budget: Reading | null
    stopping_budget: Reading | null
    last_position: Position | null
    publication_budget?: Reading | null
    publication_candidates?: string[]
  }
export class RunJournal {
  private db: Dataset
  private queue: Chart[]
  private settings: Settings
  private reports: string
  private path: string
  private historyPath: string
  private history = new Map<string, RunResult>()
  private latest: RunMetrics | null = null
  private ready = false
  private existingDocuments = new Set<string>()
  private publisher?: GitPublication
  private chartOnly: boolean
  sourceIssues: Record<string, number> = {}
  publications: Awaited<ReturnType<GitPublication['retry']>> = []
  readonly progress: CollectionProgress
  run!: Run
  constructor(
    db: Dataset,
    queue: Chart[],
    settings: Settings,
    reports: string,
    categories: Record<string, string> = {},
    publisher?: GitPublication,
    chartOnly = false
  ) {
    this.db = db
    this.queue = queue
    this.settings = settings
    this.reports = reports
    this.path = join(db.root, 'state', 'budget-run.json')
    this.historyPath = join(db.root, 'state', 'runs.jsonl')
    this.chartOnly = chartOnly
    this.progress = new CollectionProgress(db, queue, settings, categories, reports, chartOnly)
    this.publisher = publisher
  }
  private remember(row: RunResult) {
    if ('public_summary' in row && row.public_summary === true) return
    z.uuid().parse(row.run_id)
    z.iso.datetime().parse(row.started_at)
    this.history.set(row.run_id, row)
  }
  private async writeHistory() {
    const rows = [...this.history.values()].sort(
      (a, b) => a.started_at.localeCompare(b.started_at) || a.run_id.localeCompare(b.run_id)
    )
    const text = rows.map((r) => JSON.stringify(r) + '\n').join('')
    if ((await optional(this.historyPath)) !== text) {
      // report()/budget-run.json normally creates state; first-ever startup can have an empty dataset.
      await mkdir(join(this.db.root, 'state'), { recursive: true })
      await atomic(this.historyPath, text)
    }
    const last = rows.at(-1)
    if (last)
      this.latest = {
        run_id: last.run_id,
        processed_regions: last.processed_regions,
        new_markdown: last.new_markdown,
        duplicate_documents: last.duplicate_documents,
        failed_regions: last.failed_regions,
        needs_review_regions: last.needs_review_regions,
        stop_reason: last.stop_reason
      }
  }
  async recover(initial?: string | null) {
    await this.progress.load(initial)
    await this.progress.inspect(true)
    for (const r of await sourceRequests(this.db)) {
      if (r.reason) this.sourceIssues[r.reason] = (this.sourceIssues[r.reason] ?? 0) + 1
    }
    const ledger = await optional(this.historyPath)
    let damagedHistory = false
    for (const line of ledger?.trim().split('\n').filter(Boolean) ?? []) {
      try {
        this.remember(JSON.parse(line))
      } catch {
        damagedHistory = true
      }
    }
    const dir = join(this.reports, 'budget')
    const names = await readdir(dir).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return []
      throw e
    })
    let reportsRead = 0
    for (const name of names) {
      const id = name.replace(/\.json$/, '')
      if (name !== `${id}.json` || !z.uuid().safeParse(id).success) continue
      const row = JSON.parse((await optional(join(dir, name)))!)
      if (row.run_id !== id) throw new Issue('invalid_budget_report_identity')
      if (this.history.has(id) && !isDeepStrictEqual(this.history.get(id), row)) damagedHistory = true
      this.remember(row)
      reportsRead++
    }
    if (damagedHistory && !reportsRead) throw new Issue('unrecoverable_run_history')
    if (damagedHistory) this.progress.recordRepair('rebuilt_run_history_from_reports')
    await this.writeHistory()
    const raw = await optional(this.path)
    const candidate = this.progress.inFlight
    // A pointer alone cannot manufacture an in-flight claim ahead of an earlier unfinished rank.
    if (candidate && !this.db.regions.has(`ios:${candidate.app_id}:${candidate.storefront}`))
      this.progress.inFlight = null
    if (raw) {
      const prior = JSON.parse(raw)
      if (!prior.active) {
        const last = this.history.get(prior.run_id)
        if (
          last?.last_position?.app_id &&
          last.resume_position?.app_id === last.last_position.app_id &&
          last.resume_position.storefront === last.last_position.storefront &&
          last.resume_position.snapshot_id === last.last_position.snapshot_id
        )
          this.progress.inFlight = last.last_position
      }
      if (prior.active) {
        z.uuid().parse(prior.run.id)
        this.run = prior.run
        if (this.run.current) {
          if (this.run.current.snapshot_id) this.progress.resume = this.run.current
          if (this.run.current.app_id) this.progress.inFlight = this.run.current
        }
        this.progress.reconcile()
        const done = this.history.get(this.run.id)
        if (done) await this.close(done)
        else await this.finish('interrupted', null, null, null)
      }
    }
    this.progress.reconcile()
    if (this.publisher && this.progress.integrity.valid) this.publications = await this.publisher.retry()
    this.ready = true
  }
  async open(policy: DispatchPolicy, starting: Reading | null) {
    if (!this.ready) await this.recover()
    this.existingDocuments = new Set(this.db.docs.keys())
    this.run = {
      id: randomUUID(),
      started_at: new Date().toISOString(),
      start_budget: starting,
      policy,
      baseline: documentTotals(this.db),
      claims: [],
      current: null,
      attempted: {},
      agent_calls: 0
    }
    await this.save()
    await this.checkpoint(true)
  }
  private reportPath() {
    return join(this.reports, 'budget', `${this.run.id}.json`)
  }
  async save() {
    await report(this.path, { active: true, run: this.run })
  }
  async checkpoint(markdown = false) {
    const cp = this.progress.checkpoint(this.run, null, null, this.latest, null)
    await this.progress.persist(cp, markdown)
  }
  private async close(result: RunResult) {
    this.remember(result)
    await this.writeHistory()
    const cp = this.progress.checkpoint(
      this.run,
      result.end_budget,
      result.stopping_budget,
      this.latest,
      result.stop_reason
    )
    await this.progress.persist(cp, true)
    if (this.publisher && cp.integrity.valid && result.publication_budget) {
      await this.publisher.prepare(cp, result, this.db, result.publication_candidates ?? [])
      this.publications.push(...(await this.publisher.retry()))
    }
    await report(this.path, {
      active: false,
      run_id: this.run.id,
      report: this.reportPath(),
      resume_position: result.resume_position
    })
  }
  async finish(
    reason: string,
    ending: Reading | null,
    stopEvidence: Reading | null,
    updates: number | null,
    publicStop?: Reading | null
  ) {
    const r = this.run,
      end = documentTotals(this.db)
    const integrity = await this.progress.inspect()
    if (!integrity.valid) reason = integrity.error!
    const jobs = chartJobs(this.db, this.queue, this.settings, this.progress.resume)
    const queue = queueStatus(this.db, jobs, this.failures(), this.progress.resume, this.progress.inFlight, this.chartOnly)
    const apps = new Set<string>()
    let regions = 0,
      failed = 0,
      review = 0,
      blocked = 0
    for (const id of r.claims) {
      const state = await this.db.readAgentTask(id)
      if (!state?.finished) continue
      apps.add(id.app_id)
      regions++
      if (state.status === 'failed') failed++
      if (state.status === 'needs_review') review++
      if (state.status === 'blocked') blocked++
    }
    const markdown = end.markdown - r.baseline.markdown
    const result = {
      run_id: r.id,
      started_at: r.started_at,
      ended_at: new Date().toISOString(),
      policy: r.policy,
      start_budget: r.start_budget,
      end_budget: ending,
      stopping_budget: stopEvidence,
      budget_notifications: updates,
      processed_apps: apps.size,
      processed_regions: regions,
      claimed_regions: r.claims.length,
      agent_calls: r.agent_calls,
      new_privacy_documents: end.privacy - r.baseline.privacy,
      new_terms_documents: end.terms - r.baseline.terms,
      new_markdown: markdown,
      duplicate_documents: end.versions - r.baseline.versions - markdown,
      failed_regions: failed,
      needs_review_regions: review,
      blocked_regions: blocked,
      chart_failures: r.attempted,
      current_chart: (r.current ?? queue.resume_position)?.chart ?? null,
      last_position: r.current,
      ...queue,
      source_blockage: !queue.resume_position && (jobs.length || Object.keys(this.sourceIssues).length)
        ? { reason: 'no_authorized_app_sources', chart_restrictions: queue.chart_restrictions,
            unresolved_inputs: this.sourceIssues, pending_independent_regions: queue.pending_independent_regions }
        : null,
      stop_reason: reason,
      batch: this.progress.batchState(),
      publication_budget:
        publicStop ?? [stopEvidence, ending, r.start_budget].find(requiresBudgetPublication) ?? null,
      publication_candidates:
        this.publisher && this.ready
          ? [...this.db.docs.keys()].filter((id) => !this.existingDocuments.has(id))
          : [],
      integrity
    }
    const path = this.reportPath()
    await report(path, result)
    await this.close(result)
    return { ...result, report: path, publications: this.publications }
  }
  failures() {
    return new Map(Object.entries(this.run.attempted))
  }
  recordFailure(chart: Chart, reason: string) {
    this.run.attempted[chartKey(chart)] = reason
  }
}
