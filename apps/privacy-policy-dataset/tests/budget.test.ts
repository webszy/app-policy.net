import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BudgetGuard, budgetConfig, dispatchPolicy, type BudgetEvent } from '../src/agent/budget.ts'
import { AppServer } from '../src/agent/app-server.ts'
import { newTask as chartTask } from '../src/cli/queue.ts'
import { RunJournal } from '../src/agent/budget-report.ts'
import { GitPublication } from '../src/agent/publication.ts'
import { runCollection, type CollectionAgent } from '../src/agent/budget-run.ts'
import { AgentTools } from '../src/agent/workflow.ts'
import { Network } from '../src/network.ts'
import { configuration, freezeSnapshot } from '../src/sources/apple/charts.ts'
import { Dataset } from '../src/storage/legal.ts'
import { enqueueSources } from '../src/sources/independent.ts'
import { chartJobs, queueStatus } from '../src/agent/budget-queue.ts'
import { chartKey, metadataSchema, type Chart } from '../src/validators/legal.ts'

const execute = promisify(execFile)
const roots: string[] = []
const temp = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'budget-tests-'))
  roots.push(dir)
  return dir
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})
const resetsAt = () => Math.floor(Date.now() / 1000) + 86400
const window = (usedPercent: number) => ({ usedPercent, windowDurationMins: 300, resetsAt: resetsAt() })
const snapshot = (used: number) => ({
  accountId: 'fixture',
  rateLimits: { limitId: 'codex', primary: window(used) }
})
function meter(initial: unknown = snapshot(10)) {
  let listener: BudgetEvent = () => {}
  const source = {
    read: vi.fn(async (): Promise<unknown> => initial),
    listen: (f: BudgetEvent) => {
      listener = f
      return () => {
        listener = () => {}
      }
    }
  }
  return {
    source,
    guard: new BudgetGuard(source, dispatchPolicy(), 'codex/test-model'),
    emit: (method: string, value: unknown) => listener(method, value),
    update: (used: number) =>
      listener('account/rateLimits/updated', { rateLimits: { primary: window(used) } })
  }
}
describe('account quota', () => {
  it('derives the dispatch threshold from the minimum and buffer', () => {
    expect(dispatchPolicy()).toMatchObject({
      minimumRemainingPercent: 30,
      safetyBufferPercent: 5,
      stopDispatchPercent: 35,
      maxConcurrentAgents: 1,
      unknownBudgetPolicy: 'pause'
    })
    expect(dispatchPolicy(budgetConfig.parse({ safetyBufferPercent: 7 }), 20).stopDispatchPercent).toBe(27)
    expect(() => dispatchPolicy(undefined, 98)).toThrow()
    expect(() => budgetConfig.parse({ unknownBudgetPolicy: 'continue' })).toThrow()
    expect(() => budgetConfig.parse({ maxConcurrentAgents: 2 })).toThrow()
  })
  it.each([
    [64, false],
    [65, true],
    [66, true],
    [100, true]
  ] as const)('checks usedPercent %i inclusively', async (used, stop) => {
    const b = meter(snapshot(used))
    expect(await b.guard.check()).toMatchObject({ remainingPercent: 100 - used })
    expect(!!b.guard.stopped).toBe(stop)
    if (stop) expect(() => b.guard.assertDispatch()).toThrow('budget_threshold')
    else b.guard.assertDispatch()
  })
  it('accounts for the default, both windows, quota aliases and independent account spend limits', async () => {
    const b = meter({
      ...snapshot(8),
      rateLimitsByLimitId: {
        codex: { primary: window(8), secondary: window(45) },
        extra: { normalModelSlug: 'test-model', primary: window(69) },
        another: {
          normalModelSlug: 'other-model',
          primary: window(100),
          individualLimit: { remainingPercent: 41, resetsAt: resetsAt() }
        }
      }
    })
    const r = await b.guard.check()
    expect(r.remainingPercent).toBe(31)
    expect(r.windows.map((w) => w.window)).toEqual(['primary', 'secondary', 'primary', 'individualLimit'])
    expect(r.windows.at(-1)).toMatchObject({ usedPercent: 59, remainingPercent: 41 })
    expect(JSON.stringify(r)).not.toContain('fixture')
  })
  it('keeps unlabelled meters and conflicting legacy/mapped reads conservative', async () => {
    const b = meter({
      ...snapshot(71),
      rateLimitsByLimitId: { codex: { primary: window(2) }, additional: { primary: window(75) } }
    })
    expect((await b.guard.check()).remainingPercent).toBe(25)
  })
  it.each([
    {},
    { rateLimits: {} },
    { rateLimits: { primary: { usedPercent: 120 } } },
    { rateLimits: { secondary: { usedPercent: 10, resetsAt: 1 } } },
    { ...snapshot(12), rateLimitsByLimitId: { extra: { primary: {} } } }
  ])('pauses on missing, stale or malformed usage %#', async (data) => {
    const b = meter(data)
    expect(await b.guard.check()).toMatchObject({ remainingPercent: null, reason: 'budget_unknown' })
    expect(() => b.guard.assertDispatch()).toThrow()
  })
  it.each([
    { ordinaryUsageAllowed: false },
    { rateLimits: { primary: window(12), spendControlReached: true } },
    { rateLimits: { primary: window(1), rateLimitReachedType: 'workspace_member_usage_limit_reached' } }
  ])('honors backend blocks despite available percentages %#', async (data) => {
    expect((await meter({ ...snapshot(5), ...data }).guard.check()).reason).toBe('account_usage_blocked')
  })
  it('invalidates sparse notifications without losing unmentioned windows', async () => {
    const b = meter({ rateLimits: { primary: window(40), secondary: window(55) } })
    await b.guard.check()
    b.update(1)
    expect(() => b.guard.assertDispatch()).toThrow('budget_refresh_required')
    expect((await b.guard.check()).remainingPercent).toBe(45)
    b.guard.assertDispatch()
  })
  it('uses the last full snapshot to identify model-specific sparse updates', async () => {
    const b = meter({
      ...snapshot(8),
      rateLimitsByLimitId: { review: { normalModelSlug: 'other-model', primary: window(99) } }
    })
    await b.guard.check()
    b.emit('account/rateLimits/updated', { rateLimits: { limitId: 'review', primary: window(100) } })
    expect(b.guard.stopped).toBeNull()
    await b.guard.check()
    b.guard.assertDispatch()
    b.emit('account/rateLimits/updated', { rateLimits: { limitId: 'review', spendControlReached: true } })
    expect(b.guard.stopped?.reason).toBe('account_usage_blocked')
  })
  it('fails closed when the backend explicitly cannot confirm ordinary usage', async () => {
    expect(await meter({ ...snapshot(1), ordinaryUsageAllowed: null }).guard.check()).toMatchObject({
      reason: 'budget_unknown',
      remainingPercent: null,
      detail: 'ordinary_usage_unknown'
    })
  })
  it('latches a low notification arriving inside a previously healthy read', async () => {
    const b = meter()
    b.source.read.mockImplementationOnce(async () => {
      b.update(70)
      return snapshot(2)
    })
    await b.guard.check()
    expect(b.guard.stopped).toMatchObject({ source: 'updated', remainingPercent: 30 })
    await b.guard.check()
    expect(() => b.guard.assertDispatch()).toThrow('budget_threshold')
  })
  it('retains a later hard-stop notification even if the first stop was the buffer and the final read resets', async () => {
    const b = meter()
    await b.guard.check()
    b.update(65)
    b.update(70)
    expect((await b.guard.check()).remainingPercent).toBe(90)
    expect(b.guard.stopped?.remainingPercent).toBe(35)
    expect(b.guard.publicationStop).toMatchObject({ remainingPercent: 30, source: 'updated' })
  })
  it('bounds refreshes when notifications continually race reads', async () => {
    const b = meter()
    b.source.read.mockImplementation(async () => {
      b.update(2)
      return snapshot(3)
    })
    expect((await b.guard.check()).reason).toBe('budget_unknown')
    expect(b.source.read).toHaveBeenCalledTimes(3)
  })
  it('pauses on transport loss, read failure, changed account or malformed notification', async () => {
    for (const mode of ['disconnect', 'read', 'invalid', 'account']) {
      const b = meter()
      await b.guard.check()
      if (mode === 'disconnect') b.emit('connection/closed', null)
      if (mode === 'invalid') b.emit('account/rateLimits/updated', { rateLimits: { primary: {} } })
      if (mode === 'account') b.source.read.mockResolvedValue({ ...snapshot(0), accountId: 'other' })
      if (mode === 'read') b.source.read.mockRejectedValue(new Error('private error details'))
      await b.guard.check()
      expect(b.guard.stopped?.reason).toBe('budget_unknown')
      expect(JSON.stringify(b.guard.stopped)).not.toContain('private error')
    }
  })
})

const home = 'https://example.org/app'
const us: Chart = { storefront: 'us', chart: 'top-free', category: 'all-apps', device: 'iphone' }
const cn: Chart = { ...us, storefront: 'cn' }
async function fixture() {
  const root = await temp(),
    db = await new Dataset(join(root, 'data')).open()
  const { options: settings } = await configuration('config')
  const network = new Network(
    vi.fn(async () => {
      throw new Error('fixture has no live network')
    }),
    0
  )
  const adapter = {
    capture: vi.fn(async () => {
      throw Error()
    }),
    metadata: vi.fn(async () => {
      throw Error()
    })
  }
  const runOptions = {
    network,
    adapter,
    sites: [],
    grants: [],
    checks: new Map(),
    browser: false,
    maxDepth: 2,
    maxPages: 10
  }
  const reports = join(root, 'reports')
  async function add(chart: Chart, ids: string[], limit = 100) {
    await db.saveSnapshot(
      freezeSnapshot({
        ...chart,
        limit,
        captured_at: new Date().toISOString(),
        source: 'fixture',
        source_url: home,
        rights_evidence: home,
        device_evidence: home,
        entries: ids.map((app_id, i) => ({
          rank: i + 1,
          app_id,
          metadata: metadataSchema.parse({
            platform: 'ios',
            app_id,
            storefront: chart.storefront,
            app_name: 'Fixture',
            source_url: home
          })
        }))
      })
    )
  }
  function options(store = db, chartOnly = true) {
    const tools = new AgentTools(store, {
      network,
      grants: [],
      browser: false,
      settings,
      chartOnly,
      lazyChart: true,
      reports
    })
    return {
      db: store,
      reports,
      settings,
      queue: [us, cn],
      runOptions,
      workflow: 'Fixture workflow',
      next: false,
      chartOnly,
      openTools: async () => tools
    }
  }
  return { db, reports, settings, adapter, add, options }
}
function worker(
  hook = (_cmd: Record<string, unknown>) => {
    void _cmd
  }
) {
  let index = 0
  let id: { app_id: string; storefront: string }
  let subjects: string[] = []
  const agent: CollectionAgent = {
    start: vi.fn(async () => String(++index)),
    propose: vi.fn(async (_thread, input) => {
      const data = JSON.parse(input)
      if (data.assignment) {
        id = data.assignment
        const a = data.metadata.app
        subjects = ['website', 'privacy', 'terms', 'eula'].filter(
          (k) => a[k === 'privacy' ? 'privacy_policy_status' : `${k}_status`] === 'pending'
        )
      }
      const subject = subjects.shift()
      const cmd = subject
        ? {
            ...id,
            tool: 'outcome',
            subject,
            status: 'not_found',
            reason: 'no_applicable_document',
            evidence_url: home
          }
        : { ...id, tool: 'finish' }
      hook(cmd)
      return cmd
    }),
    release: vi.fn(async () => {})
  }
  return agent
}
describe('guarded chart dispatch', () => {
  it('selects a licensed independent import with no rank while a category is restricted', async () => {
    const f = await fixture()
    const input = { metadata: { platform: 'ios', storefront: 'us', app_id: '94', app_name: 'Fixture', source_url: home },
      rights_evidence: home + '/license' }
    await enqueueSources(f.db, [input], f.options().runOptions)
    const jobs = chartJobs(f.db, [{ ...us, category: '6002' }], f.settings)
    expect(queueStatus(f.db, jobs, new Map())).toMatchObject({
      chart_restrictions: { robots_disallowed: 1 }, pending_independent_regions: 1,
      resume_position: { storefront: 'us', app_id: '94', chart_id: null, rank: null, snapshot_id: null }
    })
    expect(f.db.regions.size).toBe(0)
    expect(f.adapter.capture).not.toHaveBeenCalled()
  })
  it.each([snapshot(65), {}])(
    'reports a pause before chart capture, region claim or model call %#',
    async (input) => {
      const f = await fixture()
      await f.add(us, ['41'])
      const agent = worker(),
        b = meter(input)
      const r = await runCollection({ ...f.options(), agent, guard: b.guard })
      expect(r).toMatchObject({
        processed_apps: 0,
        claimed_regions: 0,
        agent_calls: 0,
        remaining_charts: 2,
        charts_without_rankings: 1,
        known_remaining_regions: 1,
        remaining_regions: null,
        resume_position: { chart: chartKey(us), rank: 1, app_id: '41' }
      })
      expect(agent.start).not.toHaveBeenCalled()
      expect(f.db.tasks.size).toBe(0)
      expect(JSON.parse(await readFile(r.report, 'utf8'))).toMatchObject({
        stop_reason: b.guard.stopped!.reason
      })
    }
  )
  it('preserves a completed region on a post-turn stop, then resumes at the next original rank', async () => {
    const f = await fixture()
    await f.add(us, ['41', '41', '42'])
    await f.add(cn, ['41'])
    const b = meter()
    const agent = worker((cmd) => {
      if (cmd.tool === 'finish') b.source.read.mockResolvedValue(snapshot(65))
    })
    const r = await runCollection({ ...f.options(), agent, guard: b.guard })
    expect(r).toMatchObject({
      processed_apps: 1,
      processed_regions: 1,
      agent_calls: 5,
      stop_reason: 'budget_threshold',
      end_budget: { remainingPercent: 35 },
      remaining_regions: 2,
      resume_position: { rank: 3, app_id: '42' }
    })
    const reopened = await new Dataset(f.db.root).open()
    const resumed = await runCollection({ ...f.options(reopened), agent: worker(), guard: meter().guard })
    expect(resumed).toMatchObject({
      processed_apps: 2,
      processed_regions: 2,
      claimed_regions: 2,
      stop_reason: 'completed',
      remaining_charts: 0,
      new_markdown: 0
    })
    expect(await reopened.validate()).toMatchObject({ regions: 3, snapshots: 2 })
    expect(
      (await reopened.readAgentTask({ app_id: '41', storefront: 'us' }))?.events.filter(
        (e) => e.tool === 'next'
      )
    ).toHaveLength(1)
  })
  it('persists an unfinished outcome while a low notification stops the next turn', async () => {
    const f = await fixture()
    await f.add(us, ['99'])
    const b = meter()
    const agent = worker(() => b.update(74))
    const r = await runCollection({ ...f.options(), agent, guard: b.guard })
    expect(r).toMatchObject({
      claimed_regions: 1,
      processed_regions: 0,
      agent_calls: 1,
      stop_reason: 'budget_threshold',
      stopping_budget: { source: 'updated', remainingPercent: 26 },
      resume_position: { app_id: '99', rank: 1 }
    })
    expect(f.db.apps.get('ios:99:us')?.website_status).toBe('not_found')
    const next = await runCollection({ ...f.options(), agent: worker(), guard: meter().guard, next: true })
    expect(next).toMatchObject({ stop_reason: 'next_region_finished', agent_calls: 4, processed_regions: 1 })
  })
  it('never submits a turn if a low notification arrives during thread initialization', async () => {
    const f = await fixture()
    await f.add(us, ['12'])
    const b = meter(),
      agent = worker()
    agent.start = async () => {
      b.update(66)
      return 'thread'
    }
    const r = await runCollection({ ...f.options(), agent, guard: b.guard })
    expect(r.agent_calls).toBe(0)
    expect(agent.propose).not.toHaveBeenCalled()
  })
  it('processes more than ten regions, deduplicates overlapping charts and skips unlicensed feeds', async () => {
    const f = await fixture()
    const ids = Array.from({ length: 11 }, (_, i) => String(100 + i))
    const category = { ...us, category: '6002' }
    await f.add(us, ids)
    await f.add(category, [ids[0]])
    const r = await runCollection({
      ...f.options(),
      queue: [us, { ...cn, category: '6002' }, category],
      guard: meter().guard,
      agent: worker()
    })
    expect(r).toMatchObject({
      processed_regions: 11,
      processed_apps: 11,
      remaining_charts: 1,
      charts_without_rankings: 1,
      stop_reason: 'robots_disallowed'
    })
    expect(f.adapter.capture).not.toHaveBeenCalled()
    expect(f.db.tasks.get(chartKey(category))?.status).toBe('completed')
  })
  it('routes stalled or cross-region decisions to review without modifying the other region', async () => {
    const f = await fixture()
    await f.add(us, ['111', '112'])
    const agent = worker()
    agent.propose = async () => ({ tool: 'finish', app_id: '112', storefront: 'us' })
    const r = await runCollection({ ...f.options(), next: true, agent, guard: meter().guard })
    expect(r).toMatchObject({ agent_calls: 3, needs_review_regions: 1, processed_regions: 1 })
    expect(await f.db.readAgentTask({ app_id: '112', storefront: 'us' })).toBeNull()
  })
  it('continues full Top 100 coverage after an earlier limited pilot, preserving both snapshots', async () => {
    const f = await fixture()
    await f.add(us, [], 10)
    const pilot = [...f.db.snapshots.values()][0]
    await f.db.saveTask({ ...chartTask(us, f.db), status: 'completed', snapshot_id: pilot.id })
    const waiting = await runCollection({
      ...f.options(),
      settings: { ...f.options().settings, source_policies: [] },
      queue: [us],
      guard: meter().guard,
      agent: worker()
    })
    expect(waiting).toMatchObject({
      remaining_charts: 1,
      remaining_regions: null,
      stop_reason: 'chart_source_permission_unverified'
    })
    await f.add(us, ['125'])
    const finished = await runCollection({
      ...f.options(),
      queue: [us],
      guard: meter().guard,
      agent: worker()
    })
    expect(finished).toMatchObject({ remaining_charts: 0, processed_regions: 1, stop_reason: 'completed' })
    expect(f.db.snapshots.size).toBe(2)
  })
  it('drains an in-flight response on interruption and rechecks a failed model call', async () => {
    const f = await fixture()
    await f.add(us, ['32'])
    const controller = new AbortController(),
      first = meter()
    const interrupted = await runCollection({
      ...f.options(),
      guard: first.guard,
      agent: worker(() => controller.abort()),
      signal: controller.signal
    })
    expect(interrupted).toMatchObject({
      agent_calls: 1,
      processed_regions: 0,
      stop_reason: 'interrupted',
      resume_position: { app_id: '32' }
    })
    expect(f.db.apps.get('ios:32:us')?.website_status).toBe('not_found')
    const b = meter(),
      agent = worker()
    agent.propose = async () => {
      b.source.read.mockRejectedValue(Error())
      throw Error()
    }
    const failed = await runCollection({ ...f.options(), guard: b.guard, agent })
    expect(failed).toMatchObject({
      agent_calls: 1,
      stop_reason: 'budget_unknown',
      end_budget: { remainingPercent: null },
      resume_position: { rank: 1 }
    })
  })
  it('recovers a hard-interrupted run as a separate report with an unknown end budget', async () => {
    const f = await fixture()
    await f.add(us, ['31'])
    const b = meter()
    const log = new RunJournal(f.db, [us, cn], f.settings, f.reports)
    await log.open(dispatchPolicy(), await b.guard.check())
    const id = log.run.id
    const r = await runCollection({ ...f.options(), guard: meter(snapshot(75)).guard, agent: worker() })
    expect(r.run_id).not.toBe(id)
    const previous = JSON.parse(await readFile(join(f.reports, 'budget', id + '.json'), 'utf8'))
    expect(previous).toMatchObject({
      stop_reason: 'interrupted',
      end_budget: null,
      resume_position: { app_id: '31' }
    })
    expect(await readdir(join(f.reports, 'budget'))).toHaveLength(2)
  })
  it('excludes a second scheduler across datasets and preserves the first run report', async () => {
    const dir = await temp(),
      bin = join(dir, 'codex'),
      marker = join(dir, 'read-started')
    await writeFile(
      bin,
      `#!/usr/bin/env node
const fs = require('node:fs');
require('node:readline').createInterface({input:process.stdin}).on('line', async l => {
 const m=JSON.parse(l); if(!m.id) return;
 let result={};
 if(m.method==='config/read') result={config:{}};
 if(m.method==='account/rateLimits/read'){
   if(!fs.existsSync(${JSON.stringify(marker)})){fs.writeFileSync(${JSON.stringify(marker)},'1');await new Promise(r=>setTimeout(r,800))}
   result={rateLimits:{primary:{usedPercent:65}}};
 }
 console.log(JSON.stringify({id:m.id,result}));
});
`,
      { mode: 0o700 }
    )
    const env = { ...process.env, PATH: dir + ':' + process.env.PATH, TMPDIR: dir }
    const cli = resolve('src/cli/agent.ts')
    await mkdir(join(dir, 'one'))
    const one = await new Dataset(join(dir, 'one/data')).open()
    await one.saveSnapshot(freezeSnapshot({ ...us, limit: 100, captured_at: new Date().toISOString(),
      source: 'fixture', source_url: home, rights_evidence: home, device_evidence: home,
      entries: [{ rank: 1, app_id: '91' }] }))
    const first = execute(process.execPath, [cli, '--resume', '--data', join(dir, 'one', 'data')], {
      env
    }).catch((e) => e)
    await vi.waitFor(async () => expect(await readFile(marker, 'utf8')).toBe('1'), { timeout: 8000 })
    const second = await execute(process.execPath, [cli, '--next', '--data', join(dir, 'two', 'data')], {
      env
    }).catch((e) => e)
    expect(JSON.parse(second.stdout)).toMatchObject({ ok: false, error: 'dataset_locked' })
    expect(JSON.parse((await first).stdout)).toMatchObject({
      stop_reason: 'budget_threshold',
      claimed_regions: 0
    })
  }, 12000)
})

const checkpoint = async (db: Dataset) =>
  JSON.parse(await readFile(join(db.root, 'state/checkpoint.json'), 'utf8'))
const runs = async (db: Dataset) =>
  (await readFile(join(db.root, 'state/runs.jsonl'), 'utf8'))
    .trimEnd()
    .split('\n')
    .filter(Boolean)
    .map((s) => JSON.parse(s))

describe('durable collection progress', () => {
  it('settles a fully committed chart after a crash without opening an idle account connection', async () => {
    const f = await fixture()
    await f.add(us, ['72', '72'])
    await runCollection({ ...f.options(), queue: [us], guard: meter().guard, agent: worker() })
    await f.db.saveTask({
      ...f.db.tasks.get(chartKey(us))!,
      processed: [],
      ended_at: null,
      status: 'running'
    })
    const disk = await new Dataset(f.db.root).open()
    const b = meter(),
      agent = worker()
    b.source.read.mockImplementation(async () => {
      expect(disk.tasks.get(chartKey(us))).toMatchObject({ processed: ['72'], status: 'completed' })
      return snapshot(70)
    })
    const r = await runCollection({ ...f.options(disk), queue: [us], guard: b.guard, agent })
    expect(r).toMatchObject({ remaining_charts: 0, claimed_regions: 0, stop_reason: 'completed' })
    expect(disk.tasks.get(chartKey(us))).toMatchObject({ processed: ['72'], status: 'completed' })
    expect(b.source.read).not.toHaveBeenCalled()
    expect(await checkpoint(disk)).toMatchObject({
      counts: { completed_charts: 1, processed_positions: 2 },
      next_position: null
    })
    expect(agent.start).not.toHaveBeenCalled()
  })
  it('keeps the saved snapshot when a second import arrives before the first claim', async () => {
    const f = await fixture()
    await f.add(us, ['51'])
    const pause = await runCollection({
      ...f.options(),
      queue: [us],
      guard: meter(snapshot(65)).guard,
      agent: worker()
    })
    await f.add(us, ['99'])
    const disk = await new Dataset(f.db.root).open()
    const resumed = await runCollection({
      ...f.options(disk),
      queue: [us],
      guard: meter().guard,
      agent: worker()
    })
    expect(resumed.last_position).toEqual(pause.resume_position)
    expect(disk.apps.has('ios:99:us')).toBe(false)
    expect(f.adapter.capture).not.toHaveBeenCalled()
  })
  it('saves every completed region before another dispatch and checks ten regions across a restart', async () => {
    const f = await fixture()
    const ids = Array.from({ length: 11 }, (_, i) => String(200 + i))
    await f.add(us, [ids[0], ...ids])
    const first = await runCollection({
      ...f.options(),
      queue: [us],
      next: true,
      guard: meter().guard,
      agent: worker()
    })
    expect(await checkpoint(f.db)).toMatchObject({
      current: { storefront: 'us', chart: 'top-free', category_id: 'all-apps' },
      last_completed_app: { app_id: '200', app_name: 'Fixture', rank: 1 },
      next_position: { app_id: '201', rank: 3 },
      counts: { processed_positions: 2, apps: 1, app_storefronts: 1 },
      batch: { checks: 0, since_check: { regions: 1, markdown: 0 } }
    })
    const disk = await new Dataset(f.db.root).open()
    const b = meter(),
      agent = worker()
    let observed = 0
    b.source.read.mockImplementation(async () => {
      if (disk.regions.get('ios:209:us')?.finished) {
        const cp = await checkpoint(disk)
        if (cp.batch.since_check.regions === 10) {
          observed++
          expect(cp).toMatchObject({ status: 'running', next_position: { app_id: '210', rank: 12 } })
          expect(await readFile(join(dirname(disk.root), 'PROGRESS.md'), 'utf8')).toContain(
            '本批累计 10 个地区'
          )
        }
        return snapshot(70)
      }
      return snapshot(5)
    })
    agent.release = async () => {
      const cp = await checkpoint(disk)
      expect(cp.counts.finished_regions).toBe([...disk.regions.values()].filter((t) => t.finished).length)
    }
    const stopped = await runCollection({ ...f.options(disk), queue: [us], guard: b.guard, agent })
    expect(observed).toBe(1)
    expect(stopped).toMatchObject({
      processed_regions: 9,
      stop_reason: 'budget_threshold',
      publication_budget: { remainingPercent: 30 }
    })
    expect(await checkpoint(disk)).toMatchObject({
      batch: {
        checks: 1,
        since_check: { regions: 0, markdown: 0 },
        last_check: { remaining_percent: 30, regions: 10 }
      }
    })
    const final = await runCollection({
      ...f.options(disk),
      queue: [us],
      guard: meter().guard,
      agent: worker()
    })
    expect((await runs(disk)).map((r) => r.run_id)).toEqual([first.run_id, stopped.run_id, final.run_id])
    expect(await checkpoint(disk)).toMatchObject({
      status: 'completed',
      next_position: null,
      unfinished_app: null,
      counts: { completed_charts: 1, processed_positions: 12, finished_regions: 11 },
      batch: { checks: 1, since_check: { regions: 1, markdown: 0 } }
    })
  })
  it('repairs an advanced cursor, stale chart task and inconsistent indexes from committed records', async () => {
    const f = await fixture()
    await f.add(us, ['41', '42', '43'])
    const r = await runCollection({
      ...f.options(),
      queue: [us],
      next: true,
      guard: meter().guard,
      agent: worker((cmd) => {
        if (cmd.subject === 'privacy') cmd.status = 'failed'
        if (cmd.subject === 'terms') cmd.status = 'needs_review'
      })
    })
    const cp = await checkpoint(f.db)
    const t = f.db.tasks.get(chartKey(us))!
    await f.db.saveTask({ ...t, processed: ['42', '43'], status: 'completed' })
    await f.db.reindex()
    cp.counts.processed_positions = 1000
    cp.next_position.rank = 3
    cp.next_position.app_id = '43'
    cp.unfinished_app = { ...cp.next_position, stage: 'pending_extraction' }
    await writeFile(join(f.db.root, 'state/checkpoint.json'), JSON.stringify(cp))
    await f.add(us, ['99'])
    await f.db.reindex()
    await writeFile(join(f.db.root, 'indexes/apps.jsonl'), '')
    const disk = await new Dataset(f.db.root).open()
    const resumed = await runCollection({
      ...f.options(disk),
      queue: [us],
      next: true,
      guard: meter().guard,
      agent: worker()
    })
    expect(resumed).toMatchObject({
      processed_regions: 1,
      last_position: { snapshot_id: r.last_position!.snapshot_id, rank: 2, app_id: '42' }
    })
    const fixed = await checkpoint(disk)
    expect(fixed).toMatchObject({
      counts: { processed_positions: 2, failed: 1, needs_review: 1 },
      next_position: { rank: 3, app_id: '43' }
    })
    expect(fixed.repairs.map((v: { reason: string }) => v.reason)).toContain('reconciled_chart_task')
    expect(fixed.repairs.map((v: { reason: string }) => v.reason)).toContain(
      'reconciled_checkpoint_from_records'
    )
    for (const file of ['failed', 'needs-review'])
      expect(await readFile(join(disk.root, `indexes/${file}.jsonl`), 'utf8')).toContain('"app_id":"41"')
    expect(f.adapter.capture).not.toHaveBeenCalled()
    await writeFile(join(disk.root, 'indexes/apps.jsonl'), '')
    await runCollection({
      ...f.options(disk),
      queue: [us],
      guard: meter(snapshot(65)).guard,
      agent: worker()
    })
    expect((await checkpoint(disk)).repairs.map((v: { reason: string }) => v.reason)).toContain(
      'rebuilt_inconsistent_indexes'
    )
  })
  it.each(['missing', 'damaged', 'foreign'] as const)(
    'holds the original cursor when the pinned snapshot is %s',
    async (fault) => {
      const f = await fixture()
      await f.add(us, ['301', '302'])
      await runCollection({ ...f.options(), queue: [us], next: true, guard: meter().guard, agent: worker() })
      const cp = await checkpoint(f.db),
        pin = cp.current.snapshot_id
      await f.add(us, ['999'])
      const path = join(f.db.root, 'charts/us/top-free/all-apps', pin + '.json')
      if (fault === 'missing') await rm(path)
      if (fault === 'damaged') await writeFile(path, '{}')
      if (fault === 'foreign') {
        await f.add(cn, ['61'])
        const other = [...f.db.snapshots.values()].find((s) => s.storefront === 'cn')!
        await f.db.saveTask({ ...f.db.tasks.get(chartKey(us))!, snapshot_id: other.id })
      }
      const disk = await new Dataset(f.db.root).open(false, true)
      const agent = worker()
      const r = await runCollection({ ...f.options(disk), queue: [us], guard: meter().guard, agent })
      expect(r.integrity.valid).toBe(false)
      expect(r.stop_reason).toBe(
        {
          missing: 'missing_frozen_snapshot',
          damaged: 'invalid_chart_snapshot',
          foreign: 'frozen_snapshot_mismatch'
        }[fault]
      )
      if (fault !== 'foreign')
        expect(r.resume_position).toMatchObject({ snapshot_id: pin, rank: 2, app_id: '302' })
      expect(agent.start).not.toHaveBeenCalled()
      expect(f.adapter.capture).not.toHaveBeenCalled()
    }
  )
  it('recovers an interrupted finalization and upserts the existing UUID exactly once', async () => {
    const f = await fixture(),
      b = meter()
    let active = ''
    b.source.read.mockImplementation(async () => {
      try {
        const s = await readFile(join(f.db.root, 'state/budget-run.json'), 'utf8')
        if (JSON.parse(s).active) active = s
      } catch {
        /* first read */
      }
      return snapshot(20)
    })
    await f.add(us, ['19'])
    const first = await runCollection({ ...f.options(), queue: [us], guard: b.guard, agent: worker() })
    await writeFile(join(f.db.root, 'state/budget-run.json'), active)
    await rm(join(f.db.root, 'state/runs.jsonl'))
    await writeFile(join(f.db.root, 'state/checkpoint.json'), '{"truncated"')
    const reopened = await new Dataset(f.db.root).open()
    const next = await runCollection({
      ...f.options(reopened),
      queue: [us],
      guard: meter().guard,
      agent: worker()
    })
    expect(next).toMatchObject({ claimed_regions: 0, agent_calls: 0 })
    expect((await runs(reopened)).map((r) => r.run_id)).toEqual([first.run_id, next.run_id])
    expect(await checkpoint(reopened)).toMatchObject({
      counts: { apps: 1, processed_positions: 1 },
      last_completed_app: { rank: 1, app_id: '19' }
    })
  })
  it('publishes a hard or unknown stop in isolation and retries a rejected push of the same commit', async () => {
    const f = await fixture(),
      repo = dirname(f.db.root),
      bare = await temp()
    const git = async (cwd: string, ...args: string[]) =>
      (await execute('git', ['-C', cwd, ...args])).stdout.trim()
    await git(bare, 'init', '--bare', '-b', 'main')
    await git(repo, 'init', '-b', 'main')
    await git(repo, 'config', 'user.email', 'collector@example.org')
    await git(repo, 'config', 'user.name', 'Collector fixture')
    await git(repo, 'commit', '--allow-empty', '-m', 'base')
    await git(repo, 'remote', 'add', 'origin', bare)
    await git(repo, 'push', '-u', 'origin', 'main')
    await writeFile(join(repo, 'private-local.txt'), 'unrelated local commit')
    await git(repo, 'add', 'private-local.txt')
    await git(repo, 'commit', '-m', 'private local work')
    await writeFile(join(repo, 'unrelated.txt'), 'unstaged work')
    await git(repo, 'add', 'unrelated.txt')
    await writeFile(join(repo, '.env'), 'private configuration')
    const index = await git(repo, 'write-tree'),
      head = await git(repo, 'rev-parse', 'HEAD')
    const publisher = new GitPublication(repo)
    const options = { ...f.options(), queue: [us], agent: worker(), publisher }
    await f.add(us, ['999888'])
    const buffer = await runCollection({ ...options, guard: meter(snapshot(65)).guard })
    expect(buffer.publications).toEqual([])
    const hook = join(bare, 'hooks/pre-receive')
    await writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o700 })
    const hard = await runCollection({ ...options, guard: meter(snapshot(70)).guard })
    expect(hard.publications).toMatchObject([{ status: 'committed', error: 'git_push_failed' }])
    const commit = hard.publications[0].commit!
    await rm(hook)
    const unknown = await runCollection({ ...options, guard: meter({}).guard })
    expect(unknown.publications).toMatchObject([{ commit, status: 'pushed' }, { status: 'pushed' }])
    expect(await publisher.retry()).toEqual([])
    const branch = 'refs/heads/codex/collection-progress'
    const paths = await git(bare, 'ls-tree', '-r', '--name-only', branch)
    expect(paths.split('\n').sort()).toEqual(
      [
        'PROGRESS.md',
        'data/state/checkpoint.json',
        'data/state/runs.jsonl',
        `reports/budget/${hard.run_id}.json`,
        `reports/budget/${unknown.run_id}.json`
      ].sort()
    )
    for (const p of paths.split('\n')) {
      const shared = await git(bare, 'show', `${branch}:${p}`)
      expect(shared).not.toContain('999888')
      expect(shared).not.toContain('Fixture')
      expect(shared).not.toContain(buffer.run_id)
      expect(shared).not.toContain(buffer.start_budget!.at)
      expect(shared).not.toMatch(
        /usedPercent|remainingPercent|remaining_percent|resetsAt|windowDurationMins|"(?:start|end|stopping|publication)_budget"|agent_calls|起止额度/
      )
    }
    const publicLedger = (await git(bare, 'show', `${branch}:data/state/runs.jsonl`))
      .split('\n')
      .map((s) => JSON.parse(s))
    expect(publicLedger.map((r) => r.run_id)).toEqual([hard.run_id, unknown.run_id])
    expect((await runs(f.db)).map((r) => r.run_id)).toEqual([buffer.run_id, hard.run_id, unknown.run_id])
    expect((await checkpoint(f.db)).start_budget).toMatchObject({
      reason: 'budget_unknown',
      remainingPercent: null
    })
    expect(await git(repo, 'write-tree')).toBe(index)
    expect(await git(repo, 'rev-parse', 'HEAD')).toBe(head)
    expect(await git(bare, 'rev-parse', `${branch}^`)).toBe(commit)
  }, 20000)
})

describe('App Server stdio protocol', () => {
  it('correlates early turn notifications, handles sparse quota updates and only issues the expected RPCs', async () => {
    const dir = await temp()
    const log = join(dir, 'rpc.jsonl')
    await writeFile(
      join(dir, 'codex'),
      `#!/usr/bin/env node
const fs=require('node:fs');
const send=m=>console.log(JSON.stringify(m));
require('node:readline').createInterface({input:process.stdin}).on('line', l=>{
 const m=JSON.parse(l); fs.appendFileSync(${JSON.stringify(log)},l+'\\n');
 if(!m.id)return;
 let result={};
 if(m.method==='config/read')result={config:{model:'test-model',model_provider:'test-provider',mcp_servers:{external:{}}}};
 if(m.method==='account/rateLimits/read')result={rateLimits:{primary:{usedPercent:50}}};
 if(m.method==='thread/start')result={thread:{id:'fixture',ephemeral:true},model:'test-model',modelProvider:'test-provider',sandbox:{type:'readOnly',networkAccess:false}};
 if(m.method==='turn/start'){
  send({method:'item/completed',params:{threadId:'other',turnId:'early',item:{type:'agentMessage',text:'other'}}});
  send({method:'item/completed',params:{threadId:'fixture',turnId:'early',item:{type:'agentMessage',phase:'final_answer',text:JSON.stringify({request:JSON.stringify({tool:'metadata'})})}}});
  send({method:'turn/completed',params:{threadId:'fixture',turn:{id:'early',status:'completed',items:[]}}});
  send({method:'account/rateLimits/updated',params:{rateLimits:{secondary:{usedPercent:66}}}});
  result={turn:{id:'early'}};
 }
 send({id:m.id,result});
});
`,
      { mode: 0o700 }
    )
    vi.stubEnv('PATH', dir + ':' + process.env.PATH)
    const server = new AppServer(dir),
      guard = new BudgetGuard(server, dispatchPolicy())
    try {
      expect((await guard.check()).remainingPercent).toBe(50)
      const thread = await server.start('Fixture')
      guard.assertDispatch()
      expect(await server.propose(thread, 'Fixture')).toEqual({ tool: 'metadata' })
      expect((await guard.check()).remainingPercent).toBe(50)
      expect(guard.stopped).toMatchObject({ source: 'updated', remainingPercent: 34 })
      await server.release(thread)
      const calls = (await readFile(log, 'utf8'))
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s))
      expect(calls.map((c) => c.method)).toEqual([
        'initialize',
        'initialized',
        'config/read',
        'account/rateLimits/read',
        'thread/start',
        'turn/start',
        'account/rateLimits/read',
        'thread/unsubscribe'
      ])
      expect(calls[3].params).toEqual({ excludeResetCreditDetails: true, supportsLunaReserve: false })
      expect(calls[4].params).toMatchObject({
        ephemeral: true,
        environments: [],
        allowProviderModelFallback: false,
        approvalPolicy: 'never',
        sandbox: 'read-only',
        config: { mcp_servers: { external: { enabled: false } } }
      })
    } finally {
      guard.close()
      server.close()
      vi.unstubAllEnvs()
    }
  })
})
