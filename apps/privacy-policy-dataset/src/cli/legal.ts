import { parseArgs } from 'node:util'
import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { reviewedSources, Issue } from '../model.ts'
import { Network, safeTransport } from '../network.ts'
import { exclusive, report } from '../store.ts'
import { Dataset } from '../storage/legal.ts'
import { AppleCharts, configuration } from '../sources/apple/charts.ts'
import { readImport } from '../sources/import.ts'
import { importApp, processRegion, type RunOptions } from '../discovery/process.ts'
import { chartKey, chartType, storefront, type Chart } from '../validators/legal.ts'
import { compareLegal } from '../reporting/compare.ts'
import { statistics, writeReports } from '../reporting/summary.ts'
import { pool, runChart } from './queue.ts'
import { activeAgentChart, stageChart } from '../agent/chart.ts'

const pkg = fileURLToPath(new URL('../../', import.meta.url)),
  caller = (p: string) => (isAbsolute(p) ? p : resolve(process.env.INIT_CWD ?? process.cwd(), p))
const integer = (s: string | undefined, n: number, min: number, max: number) =>
  z.coerce
    .number()
    .int()
    .min(min)
    .max(max)
    .parse(s ?? n)
async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      storefront: { type: 'string' },
      chart: { type: 'string' },
      category: { type: 'string' },
      limit: { type: 'string' },
      concurrency: { type: 'string' },
      'dry-run': { type: 'boolean' },
      resume: { type: 'boolean' },
      force: { type: 'boolean' },
      'max-depth': { type: 'string' },
      'max-pages': { type: 'string' },
      all: { type: 'boolean' },
      next: { type: 'boolean' },
      agent: { type: 'boolean' },
      input: { type: 'string' },
      kind: { type: 'string' },
      config: { type: 'string' },
      data: { type: 'string' },
      reports: { type: 'string' },
      rights: { type: 'string' },
      browser: { type: 'boolean' },
      dns: { type: 'string' },
      repair: { type: 'boolean' },
      'compare-source': { type: 'boolean' },
      samples: { type: 'boolean' }
    }
  })
  const command = z
    .enum(['charts', 'run', 'resume', 'retry', 'refresh', 'stats', 'validate', 'import', 'fetch', 'sample'])
    .parse(positionals[0])
  if (positionals.length !== 1) throw new Issue('unexpected_argument')
  const dir = v.config ? caller(v.config) : join(pkg, 'config'),
    { queue, options, categories } = await configuration(dir)
  const sample = command === 'sample' || v.samples,
    root = v.data ? caller(v.data) : sample ? join(pkg, 'samples', 'phase-1.1', 'data') : join(pkg, 'data'),
    reports = v.reports ? caller(v.reports) : join(dirname(root), 'reports')
  if (v.agent && (!['run', 'retry'].includes(command) || !v.next || sample || v.force || v.all))
    throw new Issue('agent_chart_requires_run_next')
  const rightsPath = v.rights
    ? caller(v.rights)
    : join(pkg, sample ? 'samples/phase-1.1/rights.json' : 'sources/rights.json')
  const country = v.storefront ? storefront.parse(v.storefront) : undefined,
    chart = v.chart ? chartType.parse(v.chart) : undefined
  if (v.category && v.category !== 'all-apps' && !Object.hasOwn(categories, v.category))
    throw new Issue('unknown_official_category')
  if (
    (v.next && v.all) ||
    (command === 'run' && !v.next && !v.all && !country && !chart && !v.category && !v.resume)
  )
    throw new Issue('specify_next_all_or_chart_filter')
  const limit = integer(v.limit, options.limit, 1, 100),
    concurrency = integer(v.concurrency, options.concurrency, 1, 12),
    dry = !!v['dry-run']
  const access = reviewedSources(JSON.parse(await readFile(rightsPath, 'utf8')))
  const network = new Network(
    safeTransport(z.enum(['system', 'public-doh']).parse(v.dns ?? 'system') === 'public-doh'),
    options.source_approvals.some((a) => a.source === 'apple-lookup') ? 3200 : 1100,
    { allowFetch: url => !access.restricted.some(r => r.url === url && !r.allow_fetch) }
  )
  const opts: RunOptions = {
    adapter: new AppleCharts(network, options.source_approvals),
    network,
    ...access,
    browser: !!v.browser,
    sites: options.website_permissions,
    metadataRights: options.source_approvals.find((s) => s.source === 'apple-lookup')?.evidence,
    maxDepth: integer(v['max-depth'], options.max_depth, 0, 10),
    maxPages: integer(v['max-pages'], options.max_pages, 0, 100),
    checks: new Map()
  }
  const selected = queue.filter(
    (c) =>
      (!country || c.storefront === country) &&
      (!chart || c.chart === chart) &&
      (!v.category || c.category === v.category)
  )
  const work = async () => {
    const db = await new Dataset(root).open(!dry && command !== 'charts')
    if (command === 'charts')
      return selected.map((c) => ({
        ...c,
        status: db.tasks.get(chartKey(c))?.status ?? 'pending',
        snapshot_id: db.tasks.get(chartKey(c))?.snapshot_id ?? null
      }))
    if (command === 'validate') {
      if (v.repair && !dry) await db.reindex()
      const valid = await db.validate()
      if (!v['compare-source']) return valid
      const apps = [...db.apps.values()]
        .filter((a) => !country || a.storefront === country)
        .slice(0, v.limit ? limit : undefined)
      if (dry) return { ...valid, planned_regions: apps.length }
      const compared = await compareLegal(db, apps, opts)
      await report(join(reports, 'source-comparison.json'), compared)
      if (compared.checked !== compared.matched) process.exitCode = 2
      return { ...valid, checked: compared.checked, matched: compared.matched }
    }
    if (command === 'stats') return dry ? statistics(db) : writeReports(reports, db)
    if (command === 'import' || command === 'sample') {
      const path = v.input
        ? caller(v.input)
        : command === 'sample'
          ? join(pkg, 'samples/phase-1.1/apps.json')
          : null
      if (!path) throw new Issue('input_required')
      const input = await readImport(path, z.enum(['apps', 'chart']).parse(v.kind ?? 'apps'))
      const apps = input.apps.filter((i) => !country || i.metadata.storefront === country)
      if (
        command === 'sample' &&
        (input.charts.length || new Set(apps.map((i) => i.metadata.app_id)).size > 5)
      )
        throw new Issue('sample_limit_five_apps')
      if (input.charts.some((s) => !queue.some((c) => chartKey(c) === chartKey(s))))
        throw new Issue('unknown_official_chart')
      if (dry)
        return {
          imported_app_regions: v.limit ? Math.min(limit, apps.length) : apps.length,
          chart_snapshots: input.charts.length,
          dry_run: true
        }
      for (const c of input.charts) await db.saveSnapshot(c)
      for (const a of v.limit ? apps.slice(0, limit) : apps) {
        const row = await importApp(db, a)
        if (command === 'sample') await processRegion(db, row, opts)
      }
      await db.reindex()
      return writeReports(reports, db)
    }
    const existing = [...db.apps.values()].filter((a) => !country || a.storefront === country)
    const inScope = (c: Chart) => (!chart && !v.category) || selected.some((x) => chartKey(x) === chartKey(c))
    const matchesChart = (id: string, region: string) =>
      (!chart && !v.category) ||
      [...db.snapshots.values()].some(
        (s) => s.storefront === region && inScope(s) && s.entries.some((e) => e.app_id === id)
      )
    const mode = command === 'retry' ? 'retry' : command === 'resume' || v.resume ? 'resume' : 'run'
    const jobs = selected.filter((c) => {
      const state = db.tasks.get(chartKey(c))?.status ?? 'pending'
      if (mode === 'resume') return state === 'running'
      if (mode === 'retry') return ['partial', 'failed', 'blocked'].includes(state)
      return v.force || state === 'pending' || state === 'running'
    })
    const active = activeAgentChart(db)
    if (active && !v.agent && ['run', 'resume', 'fetch', 'refresh', 'retry'].includes(command))
      throw new Issue('resume_agent_chart_first')
    const batch = v.next
      ? v.agent && active && jobs.some((c) => chartKey(c) === chartKey(active))
        ? [active]
        : jobs.slice(0, 1)
      : jobs
    // A region in a resuming or retrying chart is owned by that chart's checkpoint.
    const scheduled = new Set<string>()
    if (mode !== 'run')
      for (const c of batch) {
        const id = db.tasks.get(chartKey(c))?.snapshot_id
        for (const entry of id ? (db.snapshots.get(id)?.entries ?? []) : [])
          scheduled.add(`${c.storefront}:${entry.app_id}`)
      }
    const appCommand =
      command === 'fetch' || command === 'refresh' || command === 'retry' || command === 'resume'
    const rows = appCommand
      ? existing
          .filter((a) => {
            if (!matchesChart(a.app_id, a.storefront) || scheduled.has(`${a.storefront}:${a.app_id}`))
              return false
            if (command === 'retry') return a.problems.some((p) => p.status !== 'not_found')
            if (command === 'refresh') return a.observations.length > 0
            return !a.finished_at
          })
          .slice(0, v.limit ? limit : undefined)
      : []
    if (dry)
      return {
        dry_run: true,
        planned_regions: rows.length,
        planned_charts: command === 'refresh' || command === 'fetch' ? [] : batch
      }
    if (v.agent)
      return batch.length ? stageChart(db, batch[0], opts, limit, reports, command === 'retry') : null
    if (rows.length)
      await pool(rows, concurrency, (a) =>
        processRegion(
          db,
          structuredClone(a),
          opts,
          command === 'refresh' ? 'refresh' : command === 'retry' ? 'retry' : 'run'
        )
      )
    if (command === 'refresh' || command === 'fetch') {
      await db.reindex()
      return writeReports(reports, db)
    }
    const result = []
    for (const c of batch) {
      const t = await runChart(db, c, opts, limit, concurrency, reports, mode, mode === 'run' && !!v.force)
      result.push({ chart: chartKey(c), status: t.status, reason: t.reason, snapshot_id: t.snapshot_id })
    }
    await db.reindex()
    await writeReports(reports, db)
    return result
  }
  const result = dry || command === 'charts' ? await work() : await exclusive(root, work)
  console.log(JSON.stringify(result, null, 2))
}
main().catch((e) => {
  console.error(
    e instanceof Issue
      ? e.code
      : e instanceof z.ZodError
        ? 'invalid_data_or_options'
        : `command_failed (${e.code ?? e.name})`
  )
  process.exitCode = 1
})
