import type { Dataset } from '../storage/legal.ts'
import { chartKey, type Chart, type Settings, type Snapshot, type Task } from '../validators/legal.ts'

export type ChartJob = {
  chart: Chart
  snapshot?: Snapshot
  task?: Task
  restriction: string | null
  pin?: string
}
export type Position = {
  chart: string
  snapshot_id: string | null
  rank: number | null
  app_id: string | null
  storefront: Chart['storefront']
}

export function chartJobs(
  db: Dataset,
  queue: Chart[],
  settings: Settings,
  resume?: Position | null
): ChartJob[] {
  const imports = new Map<string, Snapshot>()
  for (const s of db.snapshots.values()) {
    const key = chartKey(s)
    if (s.limit === 100 && (!imports.has(key) || s.captured_at > imports.get(key)!.captured_at))
      imports.set(key, s)
  }
  return queue.flatMap((chart) => {
    const key = chartKey(chart)
    const task = db.tasks.get(key)
    const taskPin = task?.snapshot_id ?? undefined
    const prior = taskPin && db.snapshots.get(taskPin)
    const pin =
      prior && prior.limit < 100
        ? undefined
        : (taskPin ?? (resume?.chart === key ? (resume.snapshot_id ?? undefined) : undefined))
    const pinned = pin ? db.snapshots.get(pin) : undefined
    const matches = pinned && pinned.limit === 100 && chartKey(pinned) === key
    if ((task?.status === 'completed' || task?.status === 'partial') && taskPin === pin && matches) return []
    const snapshot = pin ? (matches ? pinned : undefined) : imports.get(key)
    const source = chart.category === 'all-apps' ? 'apple-rss' : 'apple-legacy-rss'
    const permit = settings.source_approvals.find((s) => s.source === source)
    let restriction: string | null = null
    if (task?.status === 'running' && task.workflow !== 'agent')
      restriction = 'different_chart_workflow_active'
    else if (pin && !snapshot) restriction = pinned ? 'frozen_snapshot_mismatch' : 'missing_frozen_snapshot'
    else if (!snapshot)
      restriction =
        chart.category === 'kids'
          ? 'kids_chart_requires_licensed_import'
          : !permit
            ? 'chart_source_permission_unverified'
            : !permit.device_evidence
              ? 'iphone_scope_unverified'
              : null
    return [{ chart, snapshot, task, restriction, pin }]
  })
}
export function chooseChart(jobs: ChartJob[], attempted: Map<string, string>, resume?: Position | null) {
  return (
    jobs.find((j) => j.task?.status === 'running') ??
    jobs.find(
      (j) => chartKey(j.chart) === resume?.chart && resume.snapshot_id && !attempted.has(resume.chart)
    ) ??
    jobs.find((j) => !j.restriction && !attempted.has(chartKey(j.chart)))
  )
}
export function position(job: ChartJob, entry?: Snapshot['entries'][number]): Position {
  return {
    chart: chartKey(job.chart),
    storefront: job.chart.storefront,
    snapshot_id: job.snapshot?.id ?? job.pin ?? null,
    app_id: entry?.app_id ?? null,
    rank: entry?.rank ?? null
  }
}
function isFinished(db: Dataset, job: ChartJob, id: string) {
  const region = db.regions.get(`ios:${id}:${job.chart.storefront}`)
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
  inFlight?: Position | null
) {
  const known = new Set<string>()
  let unfrozen = 0
  const restrictions: Record<string, number> = {}
  for (const job of jobs) {
    const reason = job.restriction ?? attempted.get(chartKey(job.chart))
    if (reason) restrictions[reason] = (restrictions[reason] ?? 0) + 1
    if (!job.snapshot || job.snapshot.limit < 100) unfrozen++
    if (!job.snapshot) continue
    for (const e of job.snapshot.entries) {
      const id = `${job.chart.storefront}:${e.app_id}`
      if (!isFinished(db, job, e.app_id)) known.add(id)
    }
  }
  const next = chooseChart(jobs, attempted, resume) ?? jobs[0]
  let cursor = next ? position(next, firstEntry(db, next, inFlight)) : null
  if (next?.pin && !next.snapshot) {
    const recorded = [inFlight, resume].find(
      (p) => p?.snapshot_id === next.pin && p?.chart === chartKey(next.chart)
    )
    if (recorded) cursor = recorded
  }
  return {
    remaining_charts: jobs.length,
    charts_without_rankings: unfrozen,
    known_remaining_regions: known.size,
    remaining_regions: unfrozen ? null : known.size,
    chart_restrictions: restrictions,
    resume_position: cursor
  }
}
