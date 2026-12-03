import { readFile, realpath } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { AgentTools } from '../agent/workflow.ts'
import { request } from '../agent/schema.ts'
import { AppServer } from '../agent/app-server.ts'
import { BudgetGuard, dispatchPolicy } from '../agent/budget.ts'
import { runCollection } from '../agent/budget-run.ts'
import { GitPublication } from '../agent/publication.ts'
import { importApp } from '../discovery/process.ts'
import { Issue, reviewedSources } from '../model.ts'
import { Network, safeTransport } from '../network.ts'
import { AppleCharts, configuration } from '../sources/apple/charts.ts'
import { fetchDenied } from '../sources/policy.ts'
import { readImport } from '../sources/import.ts'
import { Dataset } from '../storage/legal.ts'
import { exclusive, optional, report } from '../store.ts'

const pkg = fileURLToPath(new URL('../../', import.meta.url))
const caller = (s: string) => resolve(process.env.INIT_CWD ?? process.cwd(), s)
function errorCode(e: unknown) {
  return e instanceof Issue
    ? e.code
    : e instanceof z.ZodError
      ? 'invalid_request_or_config'
      : e instanceof SyntaxError
        ? 'invalid_json'
        : 'agent_command_failed'
}
async function physical(path: string): Promise<string> {
  try {
    return await realpath(path)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    return join(await physical(dirname(path)), path.slice(dirname(path).length + 1))
  }
}
async function main() {
  const { values: v } = parseArgs({
    options: {
      samples: { type: 'boolean' },
      chart: { type: 'boolean' },
      next: { type: 'boolean' },
      resume: { type: 'boolean' },
      'until-remaining': { type: 'string' },
      'safety-buffer': { type: 'string' },
      'max-apps': { type: 'string' },
      data: { type: 'string' },
      reports: { type: 'string' },
      config: { type: 'string' },
      rights: { type: 'string' },
      dns: { type: 'string' },
      browser: { type: 'boolean' },
      input: { type: 'string' }
    }
  })
  const scheduled = !!(v.next || v.resume || v['until-remaining'] !== undefined || v['max-apps'] !== undefined)
  if (scheduled && (v.samples || v.input)) throw new Issue('budget_run_requires_formal_dataset')
  const maxApps = v['max-apps'] === undefined ? undefined : z.coerce.number().int().positive().parse(v['max-apps'])
  const sample = join(pkg, 'samples/phase-1.2')
  const root = await physical(v.data ? caller(v.data) : join(v.samples ? sample : pkg, 'data'))
  const old = await physical(join(pkg, 'samples/phase-1.1'))
  if (root === old || root.startsWith(old + sep)) throw new Issue('protected_phase_1_1_directory')
  if (v.samples && root === (await physical(join(pkg, 'data'))))
    throw new Issue('sample_requires_separate_dataset')
  const rights = v.rights
    ? caller(v.rights)
    : v.samples
      ? join(sample, 'rights.json')
      : join(pkg, 'sources/rights.json')
  let rightsText = await readFile(rights, 'utf8')
  let access = reviewedSources(JSON.parse(rightsText))
  const {
    options: settings,
    queue,
    categories
  } = await configuration(v.config ? caller(v.config) : join(pkg, 'config'))
  const budget = { ...settings.budget, safetyBufferPercent: v['safety-buffer'] === undefined ?
    settings.budget.safetyBufferPercent : z.coerce.number().int().min(0).max(100).parse(v['safety-buffer']) }
  let policy = dispatchPolicy(budget, v['until-remaining'])
  if (scheduled && policy.minimumRemainingPercent < 30) policy = dispatchPolicy(budget, 30)
  const reports = v.reports ? caller(v.reports) : join(dirname(root), 'reports')
  const server = new AppServer(caller('.'))
  const guard = new BudgetGuard(server, policy)
  const transport = safeTransport(z.enum(['system', 'public-doh']).parse(v.dns ?? 'system') === 'public-doh')
  const work = () =>
    exclusive(root, async () => {
      let workflow = ''
      let initialCheckpoint: string | null | undefined
      if (scheduled) {
        const [repoRules, collectorRules, guide] = await Promise.all(
          [join(pkg, '../../AGENTS.md'), join(pkg, 'AGENTS.md'), join(pkg, 'AGENT_WORKFLOW.md')].map((path) =>
            readFile(path, 'utf8')
          )
        )
        workflow = [
          repoRules,
          collectorRules,
          guide.split('## 单个地区任务')[1].split('## 工具输入')[0]
        ].join('\n\n')
        initialCheckpoint = await optional(join(root, 'state/checkpoint.json'))
      }
      const pace = join(root, 'state', 'network-deadlines.json')
      const deadlines = z
        .record(z.string(), z.number().finite())
        .parse(JSON.parse((await optional(pace)) ?? '{}'))
      let pending = Promise.resolve()
      const network = new Network(
        transport,
        1100,
        {
          deadlines,
          allowFetch: (url) => !fetchDenied(url, access.restricted),
          save: (next) => (pending = pending.then(() => report(pace, next)))
        }
      )
      const db = await new Dataset(root).open(true, scheduled)
      if (v.samples && new Set([...db.apps.values()].map((a) => a.app_id)).size > 10)
        throw new Issue('sample_limit_ten_apps')
      const openTools = () =>
        new AgentTools(db, {
          network,
          ...access,
          settings,
          browser: !!v.browser,
          chartOnly: !!v.chart,
          lazyChart: scheduled,
          beforeClaim: scheduled
            ? undefined
            : async () => {
                await guard.check()
                guard.assertDispatch()
              },
          reports
        })
      let tools = openTools()
      async function currentTools() {
        const currentRights = await readFile(rights, 'utf8')
        if (currentRights !== rightsText) {
          access = reviewedSources(JSON.parse(currentRights))
          rightsText = currentRights
          tools = openTools()
        }
        return tools
      }
      if (scheduled) {
        const controller = new AbortController()
        const stop = () => controller.abort()
        process.on('SIGINT', stop)
        process.on('SIGTERM', stop)
        try {
          const result = await runCollection({
            db,
            queue,
            settings,
            categories,
            publisher:
              root === (await physical(join(pkg, 'data')))
                ? new GitPublication(
                    pkg,
                    async () => reviewedSources(JSON.parse(await readFile(rights, 'utf8'))).grants
                  )
                : undefined,
            reports,
            guard,
            agent: server,
            openTools: currentTools,
            workflow,
            initialCheckpoint,
            next: !!v.next,
            maxApps,
            chartOnly: !!v.chart,
            signal: controller.signal,
            runOptions: {
              network,
              adapter: new AppleCharts(network, settings),
              ...access,
              browser: !!v.browser,
              sourcePolicy: settings,
              sites: settings.website_permissions,
              maxDepth: settings.max_depth,
              maxPages: settings.max_pages,
              checks: new Map()
            }
          })
          console.log(JSON.stringify(result, null, 2))
          if (!['completed', 'next_region_finished', 'app_limit_reached'].includes(result.stop_reason)) process.exitCode = 2
          if (result.publications.some((p) => p.error)) process.exitCode = 1
        } finally {
          process.off('SIGINT', stop)
          process.off('SIGTERM', stop)
        }
        return
      }
      async function handle(raw: string) {
        try {
          const cmd = JSON.parse(raw)
          const local = await currentTools()
          if (['snapshot', 'render', 'classify', 'retry'].includes(cmd?.tool)) {
            await guard.check()
            guard.assertDispatch()
          }
          let result: unknown
          if (cmd?.tool === 'init') {
            request.parse(cmd)
            if (!v.samples) throw new Issue('init_requires_sample_mode')
            const input = await readImport(join(sample, 'apps.json'), 'apps')
            if (
              new Set([...db.apps.values(), ...input.apps.map((a) => a.metadata)].map((a) => a.app_id)).size >
              10
            )
              throw new Issue('sample_limit_ten_apps')
            for (const row of input.apps)
              if (!db.apps.has(`ios:${row.metadata.app_id}:${row.metadata.storefront}`))
                await importApp(db, row)
            await db.reindex()
            result = await db.validate()
          } else result = await local.call(cmd)
          console.log(JSON.stringify({ ok: true, result }))
        } catch (e) {
          console.log(JSON.stringify({ ok: false, error: errorCode(e) }))
          process.exitCode = 1
        }
      }
      if (v.input) return handle(await readFile(caller(v.input), 'utf8'))
      for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity }))
        if (line.trim()) await handle(line)
    })
  try {
    if (scheduled) await exclusive(join(tmpdir(), `app-policy-budget-${process.getuid?.() ?? 'local'}`), work)
    else await work()
  } finally {
    guard.close()
    server.close()
  }
}
main().catch((e) => {
  console.log(JSON.stringify({ ok: false, error: errorCode(e) }))
  process.exitCode = 1
})
