import type { Dataset } from '../storage/legal.ts'
import { permittedMetadata } from '../sources/independent.ts'
import { chartReview, chartSourceDecision, snapshotRestriction } from '../sources/policy.ts'
import { chartKey, regionKey, type AppRecord, type Chart, type Settings, type Snapshot, type Task } from '../validators/legal.ts'

export type ChartJob = {
  chart: Chart
  snapshot?: Snapshot
  task?: Task
  restriction: string | null
  status: 'pending_snapshot' | 'ready' | 'running' | 'completed' | 'partial' | 'blocked' | 'unavailable'
  source_status: 'configured' | 'source_available' | 'unavailable'
  pin?: string
}
export type Position = {
  chart: string | null
  chart_id: string | null
  snapshot_id: string | null
  rank: number | null
  app_id: string | null
  storefront: Chart['storefront']
}
export function independentPosition(a: Pick<AppRecord, 'app_id' | 'storefront'>): Position {
  return { chart: null, chart_id: null, snapshot_id: null, rank: null, app_id: a.app_id, storefront: a.storefront }
}
export function independentRegions(db: Dataset) {
  // Older imports predate collection_source. A staged chart carries its snapshot as metadata evidence.
  const chartSources = new Set([...db.snapshots.values()].map(s => s.source_url))
  return [...db.apps.values()].filter(a =>
    permittedMetadata(a) && !a.finished_at && !a.operation && !db.regions.get(regionKey(a))?.finished &&
    (a.collection_source === 'independent' || (!a.collection_source && !a.metadata_evidence.some(u => chartSources.has(u))))
  ).sort((a, b) =>
    Number(db.regions.has(regionKey(b))) - Number(db.regions.has(regionKey(a))) ||
    a.created_at.localeCompare(b.created_at) || regionKey(a).localeCompare(regionKey(b)))
}

export function chartQueue(
  db: Dataset,
  queue: Chart[],
  settings: Settings,
  resume?: Position | null,
  limit = 100,
  agent: boolean | 'any' = true
): ChartJob[] {
  const imports = new Map<string, Snapshot>()
  for (const s of db.snapshots.values()) {
    if (!s.entries.length || snapshotRestriction(settings, s)) continue
    const key = chartKey(s)
    if (s.limit >= limit && (!imports.has(key) || s.captured_at > imports.get(key)!.captured_at))
      imports.set(key, s)
  }
  return queue.map((chart): ChartJob => {
    const key = chartKey(chart)
    const task = db.tasks.get(key)
    const taskPin = task?.snapshot_id ?? undefined
    const prior = taskPin && db.snapshots.get(taskPin)
    const pin =
      prior && prior.limit < limit
        ? undefined
        : (taskPin ?? (resume?.chart === key ? (resume.snapshot_id ?? undefined) : undefined))
    const pinned = pin ? db.snapshots.get(pin) : undefined
    const matches = pinned && pinned.limit >= limit && chartKey(pinned) === key
    const snapshot = pin ? (matches ? pinned : undefined) : imports.get(key)
    const source = chartSourceDecision(settings, chart)
    let source_status: ChartJob['source_status'] = snapshot || source.available ? 'source_available' : source.id ? 'unavailable' : 'configured'
    let restriction: string | null = null
    if (agent !== 'any' && task?.status === 'running' && (task.workflow === 'agent') !== agent)
      restriction = 'different_chart_workflow_active'
    else if (pin && !snapshot) restriction = pinned ? 'frozen_snapshot_mismatch' : 'missing_frozen_snapshot'
    else if (snapshot && !snapshot.entries.length) restriction = 'chart_empty_feed'
    else if (snapshot) restriction = snapshotRestriction(settings, snapshot)
    else {
      restriction = source.reason
      if (!restriction && task?.source_review === chartReview(settings, chart) &&
        /^(robots_disallowed|http_(401|403|404|410|451)|source_permission_denied)$/.test(task.reason ?? '')) {
        restriction = task.reason
        source_status = 'unavailable'
      }
    }
    let status: ChartJob['status'] = snapshot ? 'ready' : 'pending_snapshot'
    if (restriction) status = restriction === 'chart_empty_feed' || source_status === 'unavailable' ? 'unavailable' : 'blocked'
    else if (snapshot && task?.snapshot_id === snapshot.id &&
      (task.status === 'completed' || task.status === 'partial' || task.status === 'running')) status = task.status
    return { chart, snapshot, task, restriction, pin, status, source_status }
  })
}
export function chartJobs(db: Dataset, queue: Chart[], settings: Settings, resume?: Position | null) {
  return chartQueue(db, queue, settings, resume).filter(j => j.status !== 'completed' && j.status !== 'partial')
}
export function chooseChart(jobs: ChartJob[], attempted: Map<string, string>, resume?: Position | null) {
  const eligible = jobs.filter(j => !j.restriction && j.status !== 'completed' && j.status !== 'partial' &&
    !attempted.has(chartKey(j.chart)))
  return (
    jobs.find(j => j.restriction === 'different_chart_workflow_active') ??
    eligible.find(j => j.status === 'running') ??
    eligible.find(j => chartKey(j.chart) === resume?.chart && resume.snapshot_id) ??
    eligible[0]
  )
}
export function position(job: ChartJob, entry?: Snapshot['entries'][number]): Position {
  return {
    chart: chartKey(job.chart),
    chart_id: chartKey(job.chart),
    storefront: job.chart.storefront,
    snapshot_id: job.snapshot?.id ?? job.pin ?? null,
    app_id: entry?.app_id ?? null,
    rank: entry?.rank ?? null
  }
}
function isFinished(db: Dataset, job: ChartJob, id: string) {
  const region = db.regions.get(`ios:${id}:${job.chart.storefront}`)
  if (!region && db.apps.get(`ios:${id}:${job.chart.storefront}`)?.finished_at) return true
  if (region || job.task?.workflow === 'agent') return !!region?.finished
  return job.task?.snapshot_id === job.snapshot?.id && job.task?.processed.includes(id)
}
export function firstEntry(db: Dataset, job: ChartJob, inFlight?: Position | null) {
  const entries = job.snapshot?.entries.filter((e) => !isFinished(db, job, e.app_id)) ?? []
  if (inFlight?.snapshot_id === job.snapshot?.id && inFlight?.chart === chartKey(job.chart)) {
    const claimed = entries.find((e) => e.app_id === inFlight.app_id && e.rank === inFlight.rank)
    if (claimed) return claimed
  }
  return entries.find((e) => db.regions.has(`ios:${e.app_id}:${job.chart.storefront}`)) ?? entries[0]
}
export function queueStatus(
  db: Dataset,
  jobs: ChartJob[],
  attempted: Map<string, string>,
  resume?: Position | null,
  inFlight?: Position | null,
  chartOnly = false
) {
  const known = new Set<string>()
  let unfrozen = 0
  const restrictions: Record<string, number> = {}
  for (const job of jobs) {
    const reason = job.restriction ?? attempted.get(chartKey(job.chart))
    if (reason) restrictions[reason] = (restrictions[reason] ?? 0) + 1
    if (!job.snapshot?.entries.length || job.snapshot.limit < 100) unfrozen++
    if (!job.snapshot) continue
    for (const e of job.snapshot.entries) {
      const id = `${job.chart.storefront}:${e.app_id}`
      if (!isFinished(db, job, e.app_id)) known.add(id)
    }
  }
  const independent = chartOnly ? [] : independentRegions(db)
  for (const a of independent) known.add(`${a.storefront}:${a.app_id}`)
  const next = chooseChart(jobs, attempted, resume) ?? jobs.find(j => j.pin && !j.snapshot)
  let cursor = next ? position(next, firstEntry(db, next, inFlight)) : null
  if (next?.pin && !next.snapshot) {
    const recorded = [inFlight, resume].find(
      (p) => p?.snapshot_id === next.pin && p?.chart === chartKey(next.chart)
    )
    if (recorded) cursor = recorded
  }
  const frozen = cursor?.snapshot_id ? cursor : null
  const rankedClaim = !!(inFlight?.chart && inFlight.app_id && cursor?.chart === inFlight.chart &&
    cursor.app_id === inFlight.app_id && cursor.snapshot_id === inFlight.snapshot_id)
  if (independent.length && !rankedClaim) {
    const claimed = independent.find(a => inFlight?.chart === null && a.app_id === inFlight.app_id && a.storefront === inFlight.storefront)
    cursor = independentPosition(claimed ?? independent[0])
  }
  return {
    remaining_charts: jobs.length,
    charts_without_rankings: unfrozen,
    known_remaining_regions: known.size,
    remaining_regions: unfrozen ? null : known.size,
    chart_restrictions: restrictions,
    pending_independent_regions: independent.length,
    frozen_chart_position: frozen,
    resume_position: cursor
  }
}
