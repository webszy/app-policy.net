import { freezeSnapshot } from '../sources/apple/charts.ts'
import { Dataset } from '../storage/legal.ts'
import { chartKey, type Chart, type Task } from '../validators/legal.ts'
import { issueStatus, processRegion, rankedMetadata, type RunOptions } from '../discovery/process.ts'
import { chartReview, chartSourceDecision, snapshotRestriction } from '../sources/policy.ts'
import { writeReports } from '../reporting/summary.ts'
import { Issue } from '../model.ts'

export async function pool<T>(values: T[], n: number, work: (value: T) => Promise<unknown>) {
  let index = 0,
    stopped = false
  async function consume() {
    try {
      while (!stopped && index < values.length) await work(values[index++])
    } catch (e) {
      stopped = true
      throw e
    }
  }
  const jobs = await Promise.allSettled(Array.from({ length: Math.min(n, values.length) }, consume))
  for (const j of jobs) if (j.status === 'rejected') throw j.reason
}
export function newTask(c: Chart, db: Dataset): Task {
  return {
    ...c,
    status: 'pending',
    snapshot_id: null,
    processed: [],
    started_at: null,
    ended_at: null,
    reason: null,
    baseline: {
      apps: [...new Set([...db.apps.values()].map((a) => a.app_id))],
      developers: [
        ...new Set([...db.apps.values()].flatMap((a) => (a.developer_id ? [a.developer_id] : [])))
      ],
      documents: [...db.docs.keys()]
    }
  }
}
export async function prepareChart(
  db: Dataset,
  c: Chart,
  o: RunOptions,
  limit: number,
  reports: string,
  force = false,
  agent = false,
  requireFullLimit = false,
  selectedSnapshot?: string
) {
  const prior = db.tasks.get(chartKey(c))
  const pinned = prior?.snapshot_id ? db.snapshots.get(prior.snapshot_id) : undefined
  const expandCoverage = requireFullLimit && pinned && pinned.limit < limit
  const task = prior && !force && !expandCoverage ? structuredClone(prior) : newTask(c, db)
  if (prior?.workflow === 'agent' && (prior.snapshot_id || prior.status === 'running') && !agent && !force)
    throw new Issue('resume_agent_chart_first')
  if (!force && prior?.status === 'running' && (prior.workflow === 'agent') !== agent)
    throw new Issue('different_chart_workflow_active')
  if (agent) task.workflow = 'agent'
  else delete task.workflow
  if (task.status === 'completed' && pinned?.entries.length && !force) return { task, snapshot: undefined }
  task.started_at ??= new Date().toISOString()
  task.ended_at = null
  task.reason = null
  const pin = task.snapshot_id ?? selectedSnapshot
  let s = pin ? db.snapshots.get(pin) : undefined
  if (pin && (!s || chartKey(s) !== chartKey(c) || (requireFullLimit && s.limit < limit)))
    throw new Issue('missing_or_mismatched_frozen_snapshot')
  if (!s) {
    // Recover a durable import or an interrupted snapshot publication before contacting Apple.
    s = [...db.snapshots.values()]
      .filter(
        (s) =>
          chartKey(s) === chartKey(c) &&
          s.entries.length > 0 &&
          !(o.sourcePolicy && snapshotRestriction(o.sourcePolicy, s)) &&
          (!requireFullLimit || s.limit >= limit) &&
          (!force ||
            (s.id !== prior?.snapshot_id &&
              (!prior?.snapshot_id ||
                s.captured_at > (db.snapshots.get(prior.snapshot_id)?.captured_at ?? ''))))
      )
      .sort((a, b) => b.captured_at.localeCompare(a.captured_at))[0]
    try {
      if (!s) {
        task.status = 'pending_snapshot'
        await db.saveTask(task)
        if (o.sourcePolicy) {
          const { reason } = chartSourceDecision(o.sourcePolicy, c)
          task.source_review = chartReview(o.sourcePolicy, c)
          if (reason) throw new Issue(reason)
        }
        s = await o.adapter.capture(c, limit)
      }
      if (!s.entries.length) throw new Issue('chart_empty_feed')
      if (requireFullLimit && s.limit < limit) throw new Issue('chart_limit_below_requested_coverage')
      if (s.limit > limit) s = freezeSnapshot({ ...s, limit, entries: s.entries.slice(0, limit) })
      if (!db.snapshots.has(s.id)) await db.saveSnapshot(s)
    } catch (e) {
      const issue = issueStatus(e)
      task.reason = issue.reason
      task.status = issue.reason === 'chart_empty_feed' ? 'unavailable' : issue.status === 'blocked' ? 'blocked' : 'failed'
      task.ended_at = new Date().toISOString()
      await db.saveTask(task)
      await db.reindex()
      await writeReports(reports, db, task)
      await writeReports(reports, db)
      return { task, snapshot: undefined }
    }
  }
  const restriction = o.sourcePolicy && snapshotRestriction(o.sourcePolicy, s)
  if (!s.entries.length || restriction) {
    task.status = restriction ? 'blocked' : 'unavailable'
    task.reason = restriction ?? 'chart_empty_feed'
    task.ended_at = new Date().toISOString()
    await db.saveTask(task)
    return { task, snapshot: undefined }
  }
  task.status = 'running'
  task.snapshot_id = s.id
  await db.saveTask(task)
  return { task, snapshot: s }
}
export async function runChart(
  db: Dataset,
  c: Chart,
  o: RunOptions,
  limit: number,
  concurrency: number,
  reports: string,
  mode: 'run' | 'resume' | 'retry',
  force = false
) {
  const { task, snapshot: s } = await prepareChart(db, c, o, limit, reports, force)
  if (!s) return task
  const ids = [...new Set(s.entries.map((e) => e.app_id))],
    snapshot = s
  let checkpoint = Promise.resolve()
  await pool(ids, concurrency, async (id) => {
    const existing = db.apps.get(`ios:${id}:${c.storefront}`)
    if (task.processed.includes(id) && !(mode === 'retry' && existing?.problems.length)) return
    const entry = snapshot.entries.find((e) => e.app_id === id)!
    const app = await rankedMetadata(db, snapshot, entry, o)
    await processRegion(db, app, o, mode === 'retry' ? 'retry' : 'run', true)
    checkpoint = checkpoint.then(async () => {
      if (!task.processed.includes(id)) task.processed.push(id)
      await db.saveTask(task)
    })
    await checkpoint
  })
  task.status = ids.some((id) =>
    db.apps.get(`ios:${id}:${c.storefront}`)?.problems.some((p) => p.status !== 'not_found')
  )
    ? 'partial'
    : 'completed'
  task.ended_at = new Date().toISOString()
  await db.saveTask(task)
  await db.reindex()
  await writeReports(reports, db, task)
  await writeReports(reports, db)
  return task
}
