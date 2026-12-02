import { prepareChart } from '../cli/queue.ts'
import { importApp, issueStatus, seed, type RunOptions } from '../discovery/process.ts'
import { metadataLinks } from '../discovery/links.ts'
import { Issue } from '../model.ts'
import { withStorefront } from '../network.ts'
import { writeReports } from '../reporting/summary.ts'
import type { Dataset } from '../storage/legal.ts'
import { chartKey, metadataSchema, type Chart, type Snapshot } from '../validators/legal.ts'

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
    if (state?.finished) {
      partial ||= state.status !== 'verified'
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

export async function stageRegion(
  db: Dataset,
  snapshot: Snapshot,
  entry: Snapshot['entries'][number],
  o: RunOptions
) {
  const chart = snapshot
  if (db.apps.get(`ios:${entry.app_id}:${chart.storefront}`)?.metadata_status === 'success') return
  const row = seed(
    db,
    entry.metadata ??
      metadataSchema.parse({ platform: 'ios', app_id: entry.app_id, storefront: chart.storefront })
  )
  if (!row.metadata_rights.includes(snapshot.rights_evidence))
    row.metadata_rights.push(snapshot.rights_evidence)
  if (!row.metadata_evidence.includes(snapshot.source_url)) row.metadata_evidence.push(snapshot.source_url)
  try {
    const ranked = entry.metadata?.app_name
    const rights = ranked ? snapshot.rights_evidence : o.metadataRights
    if (!rights) throw new Issue('metadata_permission_unverified')
    const meta = ranked
      ? entry.metadata!
      : await withStorefront(chart.storefront, () => o.adapter.metadata(entry.app_id, chart.storefront))
    if (meta.app_id !== entry.app_id || meta.storefront !== chart.storefront)
      throw new Issue('metadata_identity_mismatch')
    await importApp(db, {
      metadata: { ...meta, source_url: meta.source_url ?? snapshot.source_url },
      metadata_evidence: row.metadata_evidence,
      rights_evidence: rights,
      links: []
    })
  } catch (e) {
    if (!(e instanceof Issue)) throw e
    const issue = issueStatus(e)
    row.metadata_status = issue.status
    row.source_url ??= snapshot.source_url
    row.problems = [
      ...row.problems.filter((p) => p.stage !== 'metadata'),
      {
        stage: 'metadata',
        field: null,
        url: row.source_url,
        ...issue,
        attempts: 1,
        at: new Date().toISOString()
      }
    ]
    metadataLinks(row, 'import')
    await db.saveApp(row)
  }
}
