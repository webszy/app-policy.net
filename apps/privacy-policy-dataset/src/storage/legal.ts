import { mkdir, readdir, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parse, stringify } from 'yaml'
import { z } from 'zod'
import { hash, Issue, type Permission } from '../model.ts'
import { atomic, optional } from '../store.ts'
import { freezeSnapshot } from '../sources/apple/charts.ts'
import {
  currentObservations,
  versionRef,
  chartKey,
  developerSchema,
  front,
  recordSchema,
  regionKey,
  snapshot,
  standardEula,
  taskState,
  type AppRecord,
  type Snapshot,
  type Task,
  type Front
} from '../validators/legal.ts'
import type { LegalText } from '../extractor/legal.ts'
import { agentTask, type AgentTask, type Identity } from '../agent/schema.ts'

const json = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
const indexText = (rows: unknown[]) => rows.map((x) => JSON.stringify(x) + '\n').join('')
const docPath = (key: string) => `documents/${key}.md`
async function write(path: string, data: string, immutable = false) {
  const previous = await optional(path)
  if (previous === data) return
  if (immutable && previous !== null) throw new Issue('immutable_file_conflict')
  await mkdir(dirname(path), { recursive: true })
  await atomic(path, data)
}
async function files(root: string): Promise<string[]> {
  try {
    const rows = await readdir(root, { withFileTypes: true })
    const paths = await Promise.all(
      rows.map((e) =>
        e.isDirectory()
          ? files(join(root, e.name))
          : e.isFile() && !e.name.startsWith('.') && !e.name.endsWith('.tmp')
            ? [join(root, e.name)]
            : []
      )
    )
    return paths.flat().sort()
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw e
  }
}
const transaction = z
  .strictObject({
    app: recordSchema,
    documents: z.array(z.strictObject({ front, body: z.string() })),
    agent_task: agentTask.optional()
  })
  .refine(
    (tx) =>
      !tx.agent_task ||
      (tx.app.app_id === tx.agent_task.app_id && tx.app.storefront === tx.agent_task.storefront)
  )
export function readLegalFront(input: string) {
  const end = input.indexOf('\n---\n', 4)
  if (!input.startsWith('---\n') || end < 0) throw new Issue('invalid_front_matter')
  const meta = front.parse(parse(input.slice(4, end), { maxAliasCount: 0 })),
    body = input.slice(end + 5)
  if (hash(body) !== meta.content_hash || meta.id !== meta.content_hash) throw new Issue('body_hash_mismatch')
  return { front: meta, body }
}
export function problemIndexes(apps: Iterable<AppRecord>) {
  const issues = Array.from(apps).flatMap((a) =>
    a.problems.map((p) => ({ platform: a.platform, app_id: a.app_id, storefront: a.storefront, ...p }))
  )
  return {
    failed: issues.filter(
      (i) => i.status === 'failed' || i.status === 'unsupported' || i.status === 'blocked'
    ),
    'needs-review': issues.filter((i) => i.status === 'needs_review' || i.status === 'blocked')
  }
}
export class Dataset {
  root: string
  apps = new Map<string, AppRecord>()
  docs = new Map<string, Front>()
  snapshots = new Map<string, Snapshot>()
  tasks = new Map<string, Task>()
  // Keep the scheduling fields in memory. Full plans and event logs stay on disk.
  regions = new Map<string, Pick<AgentTask, 'status' | 'finished'>>()
  recovery: string[] = []
  snapshotError = false
  private pending = Promise.resolve()
  constructor(root: string) {
    this.root = root
  }
  async open(recover = true, inspectDamagedCharts = false) {
    const journal = await optional(join(this.root, 'state', 'transaction.json'))
    if (journal && recover) {
      await this.apply(transaction.parse(JSON.parse(journal)))
      this.recovery.push('replayed_document_transaction')
    } else if (journal) throw new Issue('pending_transaction')
    for (const file of await files(join(this.root, 'apps'))) {
      const row = recordSchema.parse(JSON.parse((await optional(file))!))
      if (file !== this.appPath(row)) throw new Issue('invalid_app_path')
      this.apps.set(regionKey(row), row)
    }
    for (const file of await files(join(this.root, 'documents'))) {
      const d = readLegalFront((await optional(file))!).front
      if (file !== join(this.root, docPath(d.id))) throw new Issue('invalid_document_path')
      this.docs.set(d.id, d)
    }
    for (const file of await files(join(this.root, 'charts'))) {
      const raw = await optional(file)
      try {
        const s = snapshot.parse(JSON.parse(raw!))
        if (file !== this.snapshotPath(s) || freezeSnapshot(s).id !== s.id)
          throw new Issue('invalid_chart_snapshot')
        this.snapshots.set(s.id, s)
      } catch {
        if (!inspectDamagedCharts) throw new Issue('invalid_chart_snapshot')
        this.snapshotError = true
      }
    }
    for (const file of await files(join(this.root, 'state', 'tasks'))) {
      const t = taskState.parse(JSON.parse((await optional(file))!))
      if (file !== this.taskPath(t)) throw new Issue('invalid_task_path')
      this.tasks.set(chartKey(t), t)
    }
    for (const path of await files(join(this.root, 'state', 'agent-tasks'))) {
      const task = agentTask.parse(JSON.parse((await optional(path))!))
      if (path !== this.agentPath(task)) throw new Issue('invalid_agent_task_identity')
      this.rememberRegion(task)
    }
    if (recover && !this.snapshotError && (await optional(join(this.root, 'state', 'indexes-dirty')))) {
      await this.reindex()
      this.recovery.push('rebuilt_dirty_indexes')
    }
    return this
  }
  private appPath(app: AppRecord) {
    return join(this.root, 'apps', app.app_id, app.storefront + '.json')
  }
  private taskPath(t: Task) {
    return join(this.root, 'state', 'tasks', chartKey(t) + '.json')
  }
  private snapshotPath(s: Snapshot) {
    return join(this.root, 'charts', s.storefront, s.chart, s.category, s.id + '.json')
  }
  private async dirty() {
    await write(join(this.root, 'state', 'indexes-dirty'), '1\n')
  }
  async saveSnapshot(s: Snapshot) {
    snapshot.parse(s)
    if (freezeSnapshot(s).id !== s.id) throw new Issue('invalid_chart_snapshot')
    await this.dirty()
    await write(this.snapshotPath(s), json(s), true)
    this.snapshots.set(s.id, s)
  }
  async saveTask(t: Task) {
    taskState.parse(t)
    await this.dirty()
    await write(this.taskPath(t), json(t))
    this.tasks.set(chartKey(t), t)
  }
  private async apply(tx: z.infer<typeof transaction>) {
    for (const doc of tx.documents) {
      const path = join(this.root, docPath(doc.front.content_hash)),
        old = await optional(path)
      if (hash(doc.body) !== doc.front.content_hash) throw new Issue('body_hash_mismatch')
      if (old !== null) {
        if (readLegalFront(old).body !== doc.body) throw new Issue('immutable_file_conflict')
      } else await write(path, '---\n' + stringify(doc.front, { lineWidth: 0 }) + '---\n' + doc.body, true)
    }
    await write(this.appPath(tx.app), json(tx.app))
    if (tx.agent_task) await this.saveAgentTask(tx.agent_task)
    await unlink(join(this.root, 'state', 'transaction.json'))
  }
  private agentPath(id: Identity) {
    return join(this.root, 'state', 'agent-tasks', id.app_id, id.storefront + '.json')
  }
  async readAgentTask(id: Identity) {
    const raw = await optional(this.agentPath(id))
    if (!raw) return null
    const task = agentTask.parse(JSON.parse(raw))
    if (task.app_id !== id.app_id || task.storefront !== id.storefront)
      throw new Issue('invalid_agent_task_identity')
    return task
  }
  async saveAgentTask(task: AgentTask) {
    await write(this.agentPath(task), json(agentTask.parse(task)))
    this.rememberRegion(task)
  }
  private rememberRegion(task: AgentTask) {
    this.regions.set(`ios:${task.app_id}:${task.storefront}`, {
      finished: task.finished,
      status: task.status
    })
  }
  async saveApp(row: AppRecord, documents: { front: Front; body: string }[] = [], agent_task?: AgentTask) {
    const tx = transaction.parse({ app: row, documents, agent_task })
    this.pending = this.pending.then(async () => {
      await this.dirty()
      const path = join(this.root, 'state', 'transaction.json')
      await write(path, json(tx))
      await this.apply(tx)
      this.apps.set(regionKey(tx.app), tx.app)
      for (const d of tx.documents) if (!this.docs.has(d.front.id)) this.docs.set(d.front.id, d.front)
    })
    return this.pending
  }
  accept(app: AppRecord, source: string, resolved: string, doc: LegalText, rights: Permission) {
    const content_hash = hash(doc.body),
      collected_at = new Date().toISOString()
    const sourceRecord = { source_url: source, resolved_url: resolved, content_hash, rights }
    if (!app.document_sources.some((s) => JSON.stringify(s) === JSON.stringify(sourceRecord)))
      app.document_sources.push(sourceRecord)
    const previous = app.observations.findLast((o) => o.source_url === source && o.slot === doc.slot)
    if (previous?.content_hash !== content_hash)
      app.observations.push({
        source_url: source,
        resolved_url: resolved,
        slot: doc.slot,
        content_hash,
        document_type: doc.document_type,
        included_types: doc.included_types,
        version: (previous?.version ?? 0) + 1,
        collected_at,
        rights
      })
    const active = app.current_documents ?? currentObservations(app).map(versionRef)
    const latest = app.observations.findLast((o) => o.source_url === source && o.slot === doc.slot)!
    app.current_documents = [
      ...active.filter((r) => r.source_url !== source || r.slot !== doc.slot),
      versionRef(latest)
    ]
    const meta = front.parse({
      id: content_hash,
      document_type: doc.document_type,
      included_types: doc.included_types,
      title: doc.title,
      language: doc.language,
      source_url: source,
      resolved_url: resolved,
      effective_date: doc.effective_date,
      last_updated_date: doc.last_updated_date,
      collected_at,
      content_hash,
      rights_status: rights.license
    })
    return { front: meta, body: doc.body }
  }
  indexes() {
    const apps = [...this.apps.values()].sort((a, b) => regionKey(a).localeCompare(regionKey(b)))
    const ids = [...new Set(apps.map((a) => a.app_id))].sort(),
      devIds = [...new Set(apps.flatMap((a) => (a.developer_id ? [a.developer_id] : [])))].sort()
    const developers = devIds.map((id) =>
      developerSchema.parse({
        platform: 'ios',
        developer_id: id,
        storefronts: ['us', 'cn'].flatMap((s) => {
          const rows = apps.filter((a) => a.developer_id === id && a.storefront === s)
          if (!rows.length) return []
          const field = (key: keyof AppRecord) => rows.find((r) => r[key] !== null)?.[key] ?? null
          return [
            {
              storefront: s,
              developer_name: field('developer_name'),
              developer_store_url: field('developer_store_url'),
              seller_name: field('seller_name'),
              developer_website_url: field('developer_website_url'),
              app_ids: rows.map((r) => r.app_id)
            }
          ]
        })
      })
    )
    const documents = [...this.docs.values()]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((d) => ({ ...d, file: docPath(d.id) }))
    const versions = apps.flatMap((a) =>
      a.observations.map((o) => ({
        platform: a.platform,
        app_id: a.app_id,
        storefront: a.storefront,
        current: currentObservations(a).includes(o),
        ...o
      }))
    )
    const associations = versions.map((v) => ({
      platform: v.platform,
      app_id: v.app_id,
      storefront: v.storefront,
      current: v.current,
      document_type: v.document_type,
      source_url: v.source_url,
      slot: v.slot,
      version: v.version,
      content_hash: v.content_hash
    }))
    const references = apps.flatMap((a) =>
      a.links
        .filter((l) => l.field === 'eula_url' && (l.resolved_url ?? l.original_url) === standardEula)
        .slice(0, 1)
        .map(() => ({
          platform: a.platform,
          app_id: a.app_id,
          storefront: a.storefront,
          document_type: 'apple_standard_eula',
          source_url: standardEula,
          slot: 'whole',
          version: null,
          content_hash: null
        }))
    )
    const sources = new Map<string, unknown>()
    for (const app of apps)
      for (const v of app.document_sources) {
        const source = {
          content_hash: v.content_hash,
          source_url: v.source_url,
          resolved_url: v.resolved_url,
          storefront: app.storefront,
          rights: v.rights
        }
        sources.set(JSON.stringify(source), source)
      }
    return {
      apps: ids.map((app_id) => ({ platform: 'ios', app_id })),
      'app-storefronts': apps.map((a) => ({
        platform: a.platform,
        app_id: a.app_id,
        storefront: a.storefront,
        developer_id: a.developer_id,
        file: `apps/${a.app_id}/${a.storefront}.json`
      })),
      developers,
      documents,
      'document-sources': [...sources.values()],
      'document-versions': versions,
      'app-documents': [...associations, ...references],
      'chart-apps': [...this.snapshots.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .flatMap((s) =>
          s.entries.map((e) => ({
            snapshot_id: s.id,
            storefront: s.storefront,
            chart: s.chart,
            category: s.category,
            ...(s.source_device_scope ? { requested_device: s.device, source_device_scope: s.source_device_scope } : {}),
            rank: e.rank,
            platform: 'ios',
            app_id: e.app_id
          }))
        ),
      ...problemIndexes(apps)
    }
  }
  async reindex() {
    const indexes = this.indexes()
    for (const [name, rows] of Object.entries(indexes))
      await write(join(this.root, 'indexes', name + '.jsonl'), indexText(rows))
    for (const d of indexes.developers)
      await write(join(this.root, 'developers', d.developer_id + '.json'), json(d))
    const current = new Set(
      indexes.developers.map((d) => join(this.root, 'developers', d.developer_id + '.json'))
    )
    for (const file of await files(join(this.root, 'developers'))) if (!current.has(file)) await unlink(file)
    await unlink(join(this.root, 'state', 'indexes-dirty')).catch((e) => {
      if (e.code !== 'ENOENT') throw e
    })
  }
  async validate() {
    if (this.snapshotError) throw new Issue('invalid_chart_snapshot')
    const indexes = this.indexes(),
      used = new Set<string>()
    for (const app of this.apps.values()) {
      for (const s of app.document_sources)
        if (
          !app.observations.some((o) => o.source_url === s.source_url && o.content_hash === s.content_hash) ||
          s.source_url !== s.rights.url ||
          !(s.resolved_url === s.source_url || s.rights.redirects.includes(s.resolved_url))
        )
          throw new Issue('invalid_document_source')
      if (app.current_documents && currentObservations(app).length !== app.current_documents.length)
        throw new Issue('invalid_current_version')
      const seq = new Map<string, number>()
      for (const o of app.observations) {
        const key = JSON.stringify([o.source_url, o.slot]),
          expected = (seq.get(key) ?? 0) + 1
        if (
          !app.document_sources.some(
            (s) =>
              s.source_url === o.source_url &&
              s.resolved_url === o.resolved_url &&
              s.content_hash === o.content_hash
          ) ||
          expected !== o.version ||
          !this.docs.has(o.content_hash) ||
          o.rights.url !== o.source_url ||
          !(o.resolved_url === o.source_url || o.rights.redirects.includes(o.resolved_url))
        )
          throw new Issue('invalid_document_relation')
        seq.set(key, expected)
        used.add(o.content_hash)
      }
    }
    if (used.size !== this.docs.size) throw new Issue('orphan_document')
    for (const path of await files(join(this.root, 'state', 'agent-tasks'))) {
      const t = agentTask.parse(JSON.parse((await optional(path))!))
      const app = this.apps.get(`ios:${t.app_id}:${t.storefront}`)
      if (!app || path !== this.agentPath(t)) throw new Issue('invalid_agent_task_identity')
      for (const page of t.pages) {
        if (
          page.snapshot &&
          (page.snapshot.app_id !== t.app_id ||
            page.snapshot.storefront !== t.storefront ||
            page.snapshot.source_url !== page.source_url)
        )
          throw new Issue('invalid_agent_snapshot_identity')
        for (const a of page.attempts.filter((a) => a.files.length)) {
          if (
            !a.passed ||
            a.files.length !== a.plans.length ||
            a.results.length !== a.files.length ||
            a.reviews?.length !== a.files.length
          )
            throw new Issue('unverified_agent_document')
          for (const [i, file] of a.files.entries()) {
            const r = a.results[i],
              p = a.plans[i],
              review = a.reviews[i]
            if (
              file !== docPath(r.content_hash) ||
              p.app_id !== t.app_id ||
              p.storefront !== t.storefront ||
              p.source_url !== page.source_url ||
              review.content_hash !== r.content_hash ||
              !Object.values(review.checks).every(Boolean) ||
              !r.text_matches ||
              !r.structure_matches ||
              !r.links_match ||
              r.unmatched_blocks ||
              !r.source_blocks ||
              p.needs_review ||
              !app.observations.some(
                (o) => o.source_url === page.source_url && o.content_hash === r.content_hash
              )
            )
              throw new Issue('invalid_agent_document_relation')
          }
        }
      }
    }
    for (const t of this.tasks.values()) {
      const s = t.snapshot_id ? this.snapshots.get(t.snapshot_id) : undefined
      if (
        (t.snapshot_id && (!s || chartKey(s) !== chartKey(t))) ||
        t.processed.some(
          (id) => !s?.entries.some((e) => e.app_id === id) || !this.apps.has(`ios:${id}:${t.storefront}`)
        ) ||
        (t.status === 'completed' && (!s || s.entries.some((e) => !t.processed.includes(e.app_id))))
      )
        throw new Issue('invalid_task_checkpoint')
    }
    const uninitialized =
      this.apps.size + this.tasks.size + this.snapshots.size + this.docs.size === 0 &&
      (await files(join(this.root, 'indexes'))).length === 0
    if (!uninitialized)
      for (const [name, rows] of Object.entries(indexes))
        if ((await optional(join(this.root, 'indexes', name + '.jsonl'))) !== indexText(rows))
          throw new Issue('index_mismatch_' + name.replaceAll('-', '_'))
    if ((await files(join(this.root, 'developers'))).length !== indexes.developers.length)
      throw new Issue('developer_index_mismatch')
    for (const d of indexes.developers)
      if ((await optional(join(this.root, 'developers', d.developer_id + '.json'))) !== json(d))
        throw new Issue('developer_index_mismatch')
    return {
      valid: true,
      apps: indexes.apps.length,
      regions: this.apps.size,
      markdown: this.docs.size,
      snapshots: this.snapshots.size
    }
  }
}
