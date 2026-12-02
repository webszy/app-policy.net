import { freezeSnapshot } from '../sources/apple/charts.ts'
import { Dataset } from '../storage/legal.ts'
import { chartKey, metadataSchema, type Chart, type Task } from '../validators/legal.ts'
import { issueStatus, processRegion, seed, type RunOptions } from '../discovery/process.ts'
import { writeReports } from '../reporting/summary.ts'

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
  const prior = db.tasks.get(chartKey(c)),
    task = prior && !force ? structuredClone(prior) : newTask(c, db)
  if (task.status === 'completed' && !force) return task
  task.started_at ??= new Date().toISOString()
  task.status = 'running'
  task.ended_at = null
  task.reason = null
  await db.saveTask(task)
  let s = task.snapshot_id ? db.snapshots.get(task.snapshot_id) : undefined
  if (!s) {
    // Recover a durable import or an interrupted snapshot publication before contacting Apple.
    s = [...db.snapshots.values()]
      .filter(
        (s) =>
          chartKey(s) === chartKey(c) &&
          (!force ||
            (s.id !== prior?.snapshot_id &&
              (!prior?.snapshot_id ||
                s.captured_at > (db.snapshots.get(prior.snapshot_id)?.captured_at ?? ''))))
      )
      .sort((a, b) => b.captured_at.localeCompare(a.captured_at))[0]
    try {
      if (!s) s = await o.adapter.capture(c, limit)
      if (s.limit > limit) s = freezeSnapshot({ ...s, limit, entries: s.entries.slice(0, limit) })
      await db.saveSnapshot(s)
    } catch (e) {
      const issue = issueStatus(e)
      task.reason = issue.reason
      task.status =
        issue.status === 'blocked' || issue.reason === 'iphone_scope_unverified' ? 'blocked' : 'failed'
      task.ended_at = new Date().toISOString()
      await db.saveTask(task)
      await db.reindex()
      await writeReports(reports, db, task)
      await writeReports(reports, db)
      return task
    }
    task.snapshot_id = s.id
    await db.saveTask(task)
  }
  const ids = [...new Set(s.entries.map((e) => e.app_id))],
    snapshot = s
  let checkpoint = Promise.resolve()
  await pool(ids, concurrency, async (id) => {
    const existing = db.apps.get(`ios:${id}:${c.storefront}`)
    if (task.processed.includes(id) && !(mode === 'retry' && existing?.problems.length)) return
    const entry = snapshot.entries.find((e) => e.app_id === id)!,
      app = seed(
        db,
        entry.metadata ?? metadataSchema.parse({ platform: 'ios', app_id: id, storefront: c.storefront })
      )
    if (!app.metadata_rights.includes(snapshot.rights_evidence))
      app.metadata_rights.push(snapshot.rights_evidence)
    await processRegion(db, app, o, mode === 'retry' ? 'retry' : 'run')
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
