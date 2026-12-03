import { prepareChart } from '../cli/queue.ts'
import { rankedMetadata, type RunOptions } from '../discovery/process.ts'
import { Issue } from '../model.ts'
import { writeReports } from '../reporting/summary.ts'
import type { Dataset } from '../storage/legal.ts'
import { chartKey, type Chart, type Snapshot } from '../validators/legal.ts'

export function activeAgentChart(db: Dataset) {
  return [...db.tasks.values()].find((t) => t.workflow === 'agent' && t.status === 'running')
}
// Called after each finished region and on resume. The durable regional task is authoritative.
export async function reconcileChart(
  db: Dataset,
  reports: string,
  allowUnstaged = false,
  t = activeAgentChart(db)
) {
  if (!t) return null
  const s = t.snapshot_id && db.snapshots.get(t.snapshot_id)
  if (!s) throw new Issue('resume_chart_preparation')
  const ids = [...new Set(s.entries.map((e) => e.app_id))]
  if (!ids.length) {
    await db.saveTask({ ...t, status: 'unavailable', reason: 'chart_empty_feed', ended_at: new Date().toISOString() })
    await db.reindex()
    return []
  }
  const remaining = []
  const processed = []
  let partial = false
  for (const app_id of ids) {
    const app = db.apps.get(`ios:${app_id}:${t.storefront}`)
    if (!app) {
      if (!allowUnstaged) throw new Issue('resume_chart_preparation')
      continue
    }
    const state = await db.readAgentTask(app)
    if (state?.finished || (!state && app.finished_at)) {
      partial ||= state ? state.status !== 'verified' : app.problems.some(p => p.status !== 'not_found')
      processed.push(app_id)
    } else remaining.push(app)
  }
  t.processed = processed
  if (processed.length === ids.length) {
    t.status = partial ? 'partial' : 'completed'
    t.ended_at = new Date().toISOString()
  }
  await db.saveTask(t)
  await db.reindex()
  if (processed.length === ids.length) {
    await writeReports(reports, db, t)
    await writeReports(reports, db)
  }
  return remaining
}
export async function stageChart(
  db: Dataset,
  chart: Chart,
  o: RunOptions,
  limit: number,
  reports: string,
  retry = false
) {
  if ([...db.tasks.values()].some((t) => t.status === 'running' && chartKey(t) !== chartKey(chart)))
    throw new Issue('finish_active_chart_first')
  const { task, snapshot } = await prepareChart(db, chart, o, limit, reports, false, true)
  if (!snapshot) return task
  for (const entry of snapshot.entries) {
    if (retry) {
      const region = await db.readAgentTask({ app_id: entry.app_id, storefront: chart.storefront })
      if (region?.finished && region.status !== 'verified') {
        region.finished = false
        region.status = 'pending_discovery'
        await db.saveAgentTask(region)
      }
    }
    await stageRegion(db, snapshot, entry, o)
  }
  await reconcileChart(db, reports)
  return task
}

export async function stageRegion(db: Dataset, snapshot: Snapshot, entry: Snapshot['entries'][number], o: RunOptions) {
  await rankedMetadata(db, snapshot, entry, o)
}
