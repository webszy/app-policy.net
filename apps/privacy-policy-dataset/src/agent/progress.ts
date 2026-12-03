import { isDeepStrictEqual } from 'node:util'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { Issue } from '../model.ts'
import { Dataset, problemIndexes } from '../storage/legal.ts'
import { atomic, optional, report } from '../store.ts'
import { appleId, chartKey, snapshotDevice, storefront, type Chart, type Settings } from '../validators/legal.ts'
import { chartJobs, independentPosition, queueStatus, type Position } from './budget-queue.ts'
import type { Reading } from './budget.ts'
import { renderProgress } from './progress-markdown.ts'
import { reconcileChart } from './chart.ts'

const count = z.int().nonnegative()
const position = z.object({
  chart: z.string().regex(/^(us|cn)\.top-(free|paid)\.(all-apps|kids|\d{4})$/).nullable(),
  storefront,
  snapshot_id: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  rank: z.int().min(1).max(100).nullable(),
  app_id: appleId.nullable()
}).refine(p => p.chart !== null || (p.snapshot_id === null && p.rank === null))
  .transform(p => ({ ...p, chart_id: p.chart }))
const anchor = z.object({ regions: count, markdown: count })
const batch = z.object({
  anchor,
  checks: count,
  last_check: z
    .object({
      at: z.iso.datetime(),
      regions: count,
      markdown: count,
      remaining_percent: z.int().min(0).max(100).nullable()
    })
    .nullable()
})
const repair = z.object({ at: z.iso.datetime(), reason: z.string().regex(/^[a-z_]+$/) })
const priorState = z.object({
  schema_version: z.literal(1),
  next_position: position.nullable(),
  unfinished_app: position.nullable(),
  last_completed_app: position.nullable(),
  frozen_chart_position: position.nullish(),
  batch,
  repairs: z.array(repair)
})
export type Checkpoint = ReturnType<CollectionProgress['checkpoint']>
export type Integrity = { valid: boolean; error: string | null }
export type RunMetrics = {
  run_id: string
  processed_regions: number
  new_markdown: number
  duplicate_documents: number
  failed_regions: number
  needs_review_regions: number
  stop_reason: string
}
export function documentTotals(db: Dataset) {
  let privacy = 0,
    terms = 0,
    versions = 0
  for (const doc of db.docs.values()) {
    if (doc.included_types.includes('privacy_policy')) privacy++
    if (doc.included_types.some((t) => ['terms_of_use', 'terms_of_service', 'user_agreement'].includes(t)))
      terms++
  }
  for (const app of db.apps.values()) versions += app.observations.length
  return { markdown: db.docs.size, privacy, terms, versions }
}
export class CollectionProgress {
  private db: Dataset
  private queue: Chart[]
  private settings: Settings
  private categories: Record<string, string>
  private reports: string
  private chartOnly: boolean
  private path: string
  private prior: Record<string, unknown> | null = null
  private anchor!: z.infer<typeof batch>
  private repairs: z.infer<typeof repair>[] = []
  private previousLast: Position | null = null
  resume: Position | null = null
  inFlight: Position | null = null
  integrity: Integrity = { valid: false, error: 'not_checked' }
  constructor(
    db: Dataset,
    queue: Chart[],
    settings: Settings,
    categories: Record<string, string>,
    reports: string,
    chartOnly = false
  ) {
    this.db = db
    this.queue = queue
    this.settings = settings
    this.categories = categories
    this.reports = reports
    this.chartOnly = chartOnly
    this.path = join(db.root, 'state', 'checkpoint.json')
  }
  private watermark() {
    let regions = 0
    for (const task of this.db.regions.values()) if (task.finished) regions++
    return { regions, markdown: this.db.docs.size }
  }
  recordRepair(reason: string) {
    this.repairs.push({ at: new Date().toISOString(), reason })
  }
  async load(initial?: string | null) {
    const raw = initial === undefined ? await optional(this.path) : initial
    this.anchor = { anchor: { regions: 0, markdown: 0 }, checks: 0, last_check: null }
    if (raw !== null) {
      try {
        const data = JSON.parse(raw)
        if (typeof data?.schema_version === 'number' && data.schema_version > 1)
          throw new Issue('unsupported_checkpoint_version')
        const saved = priorState.parse(data)
        if (
          data.requires_local_dataset === true &&
          (data.counts?.app_storefronts > this.db.apps.size ||
            data.counts?.markdown > this.db.docs.size ||
            data.charts?.some(
              (c: { snapshot_id?: string }) => c.snapshot_id && !this.db.snapshots.has(c.snapshot_id)
            ))
        )
          throw new Issue('restore_local_dataset')
        this.prior = data
        this.resume = saved.frozen_chart_position ?? saved.next_position
        this.inFlight = saved.unfinished_app
        this.previousLast = saved.last_completed_app
        this.anchor = saved.batch
        this.repairs = saved.repairs
        const total = this.watermark()
        if (this.anchor.anchor.regions > total.regions || this.anchor.anchor.markdown > total.markdown) {
          this.anchor.anchor = { regions: 0, markdown: 0 }
          this.recordRepair('rebuilt_batch_counters')
        }
      } catch (e) {
        if (e instanceof Issue) throw e
        // A damaged derived file cannot erase a committed region or suppress a due batch.
        this.anchor.anchor = { regions: 0, markdown: 0 }
        this.recordRepair('rebuilt_invalid_checkpoint')
      }
    }
    for (const reason of this.db.recovery) this.recordRepair(reason)
  }
  async inspect(recover = false): Promise<Integrity> {
    const db = this.db
    try {
      if (db.snapshotError) throw new Issue('invalid_chart_snapshot')
      if (this.resume?.chart && this.resume.snapshot_id && !db.tasks.get(this.resume.chart)?.snapshot_id) {
        const s = db.snapshots.get(this.resume.snapshot_id)
        if (!s) throw new Issue('missing_frozen_snapshot')
        if (chartKey(s) !== this.resume.chart || s.limit !== 100) throw new Issue('frozen_snapshot_mismatch')
      }
      for (const t of db.tasks.values()) {
        if (!t.snapshot_id) continue
        const s = db.snapshots.get(t.snapshot_id)
        if (!s) throw new Issue('missing_frozen_snapshot')
        if (chartKey(t) !== chartKey(s)) throw new Issue('frozen_snapshot_mismatch')
        if (recover && t.workflow === 'agent' && ['running', 'partial', 'completed'].includes(t.status)) {
          const ids = [...new Set(s.entries.map((e) => e.app_id))]
          const processed = ids.filter((id) => {
            const key = `ios:${id}:${t.storefront}`
            return db.regions.get(key)?.finished ?? !!db.apps.get(key)?.finished_at
          })
          const expected =
            processed.length < ids.length
              ? 'running'
              : ids.some((id) => {
                  const key = `ios:${id}:${t.storefront}`, state = db.regions.get(key)
                  return state ? state.status !== 'verified' : db.apps.get(key)?.problems.some(p => p.status !== 'not_found')
                })
                ? 'partial'
                : 'completed'
          if (expected !== t.status || !isDeepStrictEqual(t.processed, processed)) {
            await reconcileChart(db, this.reports, true, { ...t, status: 'running', ended_at: null })
            this.recordRepair('reconciled_chart_task')
          }
        }
      }
      if (await optional(join(db.root, 'state', 'indexes-dirty'))) {
        await db.reindex()
        if (recover) this.recordRepair('rebuilt_dirty_indexes')
      }
      // Reopen to check actual snapshot bytes, Markdown hashes, agent receipts and on-disk indexes.
      const disk = await new Dataset(db.root).open(false)
      try {
        await disk.validate()
      } catch (e) {
        if (!(
          recover &&
          e instanceof Issue &&
          (e.code.startsWith('index_mismatch_') || e.code === 'developer_index_mismatch')
        ))
          throw e
        await disk.reindex()
        await disk.validate()
        this.recordRepair('rebuilt_inconsistent_indexes')
      }
      this.integrity = { valid: true, error: null }
    } catch (e) {
      this.integrity = { valid: false, error: e instanceof Issue ? e.code : 'invalid_dataset' }
    }
    return this.integrity
  }
  private facts(attempted: Map<string, string>) {
    const db = this.db
    const jobs = chartJobs(db, this.queue, this.settings, this.resume)
    const pending = new Map(jobs.map((j) => [chartKey(j.chart), j]))
    const queue = queueStatus(db, jobs, attempted, this.resume, this.inFlight, this.chartOnly)
    const name = (p: Position) =>
      db.apps.get(`ios:${p.app_id}:${p.storefront}`)?.app_name ??
      db.snapshots.get(p.snapshot_id ?? '')?.entries.find((e) => e.rank === p.rank && e.app_id === p.app_id)
        ?.metadata?.app_name ??
      null
    let last: { position: Position; at: string; preferred: boolean } | undefined
    const charts = this.queue.map((c) => {
      const key = chartKey(c),
        job = pending.get(key),
        t = db.tasks.get(key)
      const s = job ? job.snapshot : db.snapshots.get(t?.snapshot_id ?? '')
      const processed = new Set(t?.snapshot_id === s?.id ? t?.processed : [])
      let positions = 0
      for (const e of s?.entries ?? []) {
        if (!processed.has(e.app_id)) continue
        positions++
        const p = { chart: key, chart_id: key, storefront: c.storefront, snapshot_id: s!.id, rank: e.rank, app_id: e.app_id }
        const at = db.apps.get(`ios:${e.app_id}:${c.storefront}`)?.finished_at ?? t?.ended_at ?? ''
        const preferred = [this.inFlight, this.previousLast].some(
          (x) => x?.snapshot_id === p.snapshot_id && x.rank === p.rank && x.app_id === p.app_id
        )
        if (!last || at > last.at || (at === last.at && preferred && !last.preferred))
          last = { position: p, at, preferred }
      }
      const reason = job ? job.restriction ?? attempted.get(key) ?? null : t?.reason ?? null
      return {
        key,
        storefront: c.storefront,
        chart: c.chart,
        category_id: c.category,
        requested_device: c.device,
        source_device_scope: s ? snapshotDevice(s) : 'unspecified',
        category: this.categories[c.category] ?? (c.category === 'all-apps' ? '总榜' : c.category),
        snapshot_id: s?.id ?? job?.pin ?? null,
        positions,
        ranked: s?.entries.length ?? null,
        status: job && !job.restriction && attempted.has(key) ? 'unavailable' : job?.status ?? t!.status,
        reason
      }
    })
    for (const app of db.apps.values()) {
      if (!app.finished_at || app.collection_source === 'chart') continue
      const preferred = [this.inFlight, this.previousLast].some(x => x?.chart === null && x.app_id === app.app_id && x.storefront === app.storefront)
      if (!last || app.finished_at > last.at || (app.finished_at === last.at && preferred && !last.preferred))
        last = { position: independentPosition(app), at: app.finished_at, preferred }
    }
    const completed = last
    const p = queue.resume_position
    const state = p?.app_id ? db.regions.get(`ios:${p.app_id}:${p.storefront}`) : null
    const claimed =
      p?.app_id &&
      this.inFlight?.app_id === p.app_id &&
      this.inFlight.storefront === p.storefront &&
      this.inFlight?.rank === p.rank &&
      this.inFlight?.snapshot_id === p.snapshot_id
    const unfinished =
      p?.app_id && (state || claimed)
        ? { ...p, app_name: name(p), stage: state?.status ?? 'pending_metadata' }
        : null
    const documents = documentTotals(db)
    const problems = problemIndexes(db.apps.values())
    const current = charts.find((c) => c.key === (p ?? completed?.position)?.chart) ?? null
    return {
      current: current && {
        storefront: current.storefront,
        chart: current.chart,
        category: current.category,
        category_id: current.category_id,
        snapshot_id: current.snapshot_id
      },
      last_completed_app: completed ? { ...completed.position, app_name: name(completed.position) } : null,
      next_position: p && { ...p, app_name: p.app_id ? name(p) : null },
      frozen_chart_position: queue.frozen_chart_position,
      unfinished_app: unfinished,
      counts: {
        completed_charts: charts.filter((c) => ['partial', 'completed'].includes(c.status)).length,
        processed_positions: charts.reduce((n, c) => n + c.positions, 0),
        apps: new Set([...db.apps.values()].map((a) => a.app_id)).size,
        app_storefronts: db.apps.size,
        finished_regions: this.watermark().regions,
        privacy_documents: documents.privacy,
        terms_documents: documents.terms,
        markdown: documents.markdown,
        duplicate_documents: documents.versions - documents.markdown,
        failed: problems.failed.length,
        needs_review: problems['needs-review'].length
      },
      charts,
      queue
    }
  }
  reconcile() {
    if (!this.prior) return
    const facts = this.facts(new Map())
    for (const key of ['current', 'last_completed_app', 'next_position', 'unfinished_app', 'counts'] as const)
      if (!isDeepStrictEqual(this.prior[key], facts[key])) {
        this.recordRepair('reconciled_checkpoint_from_records')
        break
      }
  }
  batchDelta() {
    const total = this.watermark()
    return {
      regions: total.regions - this.anchor.anchor.regions,
      markdown: total.markdown - this.anchor.anchor.markdown
    }
  }
  closeBatch(reading: Reading) {
    this.anchor = {
      anchor: this.watermark(),
      checks: this.anchor.checks + 1,
      last_check: { ...this.batchDelta(), at: reading.at, remaining_percent: reading.remainingPercent }
    }
  }
  batchState() {
    return { ...this.anchor, since_check: this.batchDelta() }
  }
  checkpoint(
    run: {
      id: string
      started_at: string
      start_budget: Reading | null
      baseline: { markdown: number }
      attempted: Record<string, string>
    },
    ending: Reading | null,
    stop: Reading | null,
    latest: RunMetrics | null,
    reason: string | null
  ) {
    const { queue, ...facts } = this.facts(new Map(Object.entries(run.attempted)))
    return {
      schema_version: 1,
      status: reason === null ? 'running' : reason === 'completed' ? 'completed' : 'paused',
      updated_at: new Date().toISOString(),
      ...facts,
      batch: this.batchState(),
      run_id: run.id,
      started_at: run.started_at,
      new_documents: this.db.docs.size - run.baseline.markdown,
      start_budget: run.start_budget,
      end_budget: ending,
      stopping_budget: stop,
      stop_reason: reason,
      latest_run: latest,
      integrity: this.integrity,
      repairs: this.repairs,
      remaining_charts: queue.remaining_charts,
      remaining_regions: queue.remaining_regions
    }
  }
  async persist(cp: Checkpoint, markdown: boolean) {
    if (this.prior && isDeepStrictEqual({ ...this.prior, updated_at: cp.updated_at }, cp))
      cp.updated_at = String(this.prior.updated_at)
    else await report(this.path, cp)
    this.prior = structuredClone(cp)
    this.resume = cp.frozen_chart_position ?? cp.next_position
    this.inFlight = cp.unfinished_app
    this.previousLast = cp.last_completed_app
    if (markdown) {
      const path = join(
          basename(this.db.root) === 'data' ? dirname(this.db.root) : this.db.root,
          'PROGRESS.md'
        ),
        text = renderProgress(cp)
      if ((await optional(path)) !== text) await atomic(path, text)
    }
  }
}
