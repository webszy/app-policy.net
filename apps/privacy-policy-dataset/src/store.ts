import { readFile, writeFile, mkdir, rename, rm, readdir, link, unlink, open, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { parse, stringify } from 'yaml'
import { z } from 'zod'
import {
  appKey,
  appSchema,
  failureSchema,
  frontSchema,
  hash,
  Issue,
  policySchema,
  type App,
  type Failure,
  type Metadata,
  type Permission,
  type Policy,
} from './model.ts'
import type { Extract } from './extract.ts'

const names = ['apps', 'policies', 'failed'] as const
const lines = (rows: unknown[]) => rows.map((row) => JSON.stringify(row) + '\n').join('')
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'
export async function optional(path: string) {
  try {
    return await readFile(path, 'utf8')
  } catch (e) {
    if (missing(e)) return null
    throw e
  }
}
export async function atomic(path: string, value: string) {
  const temp = path + '.' + randomUUID() + '.tmp'
  await writeFile(temp, value, { flag: 'wx', mode: 0o600 })
  await rename(temp, path)
}
export function slug(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 68) || 'unknown'
  )
}
export function readFront(text: string) {
  const end = text.indexOf('\n---\n', 4)
  if (!text.startsWith('---\n') || end < 0) throw new Issue('invalid_front_matter')
  const front = frontSchema.parse(parse(text.slice(4, end), { maxAliasCount: 0 }))
  return { front, body: text.slice(end + 5) }
}

// Use an atomic hard-link for owner publication. Recovery only reclaims a dead
// PID on this host. Each completed URL gets a redo journal before visible files.
export async function exclusive<T>(root: string, work: () => Promise<T>) {
  await mkdir(root, { recursive: true })
  const owner = join(root, '.owner-' + randomUUID()),
    lock = join(root, '.lock')
  const processInfo = JSON.stringify({ host: hostname(), pid: process.pid })
  await writeFile(owner, processInfo, { flag: 'wx', mode: 0o600 })
  let held = false
  try {
    try {
      await link(owner, lock)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const info = JSON.parse(await readFile(lock, 'utf8'))
      if (info.host !== hostname() || !Number.isSafeInteger(info.pid)) throw new Issue('dataset_locked')
      try {
        process.kill(info.pid, 0)
        throw new Issue('dataset_locked')
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e
      }
      // A second contender must not unlink a newly acquired lock.
      const reclaim = lock + '.reclaim'
      const fd = await open(reclaim, 'wx').catch(() => {
        throw new Issue('dataset_locked')
      })
      try {
        if ((await optional(lock)) !== JSON.stringify(info)) throw new Issue('dataset_locked')
        await unlink(lock)
        await link(owner, lock)
      } finally {
        await fd.close()
        await unlink(reclaim)
      }
    }
    held = true
    return await work()
  } finally {
    if (held) await unlink(lock)
    await unlink(owner)
  }
}

const journalSchema = z.strictObject({
  apps: z.array(appSchema),
  policies: z.array(policySchema),
  failed: z.array(failureSchema),
  document: z.strictObject({ file: policySchema.shape.file, text: z.string() }).nullable(),
})
type Journal = z.output<typeof journalSchema>
export class Store {
  root: string
  apps: App[] = []
  policies: Policy[] = []
  failed: Failure[] = []
  private pending: Journal['document'] = null
  constructor(root: string) {
    this.root = root
  }
  async load(recover = false) {
    const journal = await optional(join(this.root, '.pending.json'))
    if (journal) {
      if (!recover) throw new Issue('pending_transaction')
      await this.apply(journalSchema.parse(JSON.parse(journal)))
    }
    const rows = await Promise.all(
      names.map(async (n) =>
        ((await optional(join(this.root, n + '.jsonl'))) ?? '')
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l))
      )
    )
    this.apps = rows[0].map((x) => appSchema.parse(x))
    this.policies = rows[1].map((x) => policySchema.parse(x))
    this.failed = rows[2].map((x) => failureSchema.parse(x))
    return this
  }
  private async apply(j: Journal) {
    if (j.document) {
      const path = join(this.root, j.document.file)
      await mkdir(dirname(path), { recursive: true })
      const old = await optional(path)
      if (old === null) await atomic(path, j.document.text)
      else if (old !== j.document.text) throw new Issue('immutable_file_conflict')
    }
    for (const name of names) {
      const path = join(this.root, name + '.jsonl'),
        data = lines(j[name])
      if ((await optional(path)) !== data) await atomic(path, data)
    }
    await rm(join(this.root, '.pending.json'))
  }
  async save() {
    const data = { apps: this.apps, policies: this.policies, failed: this.failed, document: this.pending }
    await atomic(join(this.root, '.pending.json'), JSON.stringify(data))
    await this.apply(data)
    this.pending = null
  }
  add(meta: Metadata, source: string) {
    source = appSchema.shape.source.parse(source)
    const key = appKey(meta),
      prior = this.apps.find((a) => a.key === key)
    if (prior) {
      const { topics, metadata_sources, ...fields } = meta
      for (const k of Object.keys(fields) as (keyof typeof fields)[])
        if (fields[k] !== null) prior.metadata[k] = fields[k]
      prior.metadata.topics = [...new Set([...prior.metadata.topics, ...topics])]
      prior.metadata.metadata_sources = [
        ...new Set([...prior.metadata.metadata_sources, ...metadata_sources]),
      ]
      this.linkKnownPolicy(prior)
      return prior
    }
    const row = { key, metadata: meta, source, policies: [] }
    this.apps.push(row)
    this.linkKnownPolicy(row)
    return row
  }
  private linkKnownPolicy(app: App) {
    const current = this.policies.findLast((p) => p.url === app.metadata.privacy_policy_url)
    if (current) this.associate([app], current)
  }
  associate(apps: App[], policy: Policy) {
    for (const app of apps)
      if (!app.policies.some((p) => p.url === policy.url && p.version === policy.version))
        app.policies.push({ url: policy.url, version: policy.version, content_hash: policy.content_hash })
  }
  accept(apps: App[], url: string, resolved: string, doc: Extract, rights: Permission) {
    const digest = hash(doc.body)
    const prior = this.policies.findLast((p) => p.url === url)
    const duplicate = this.policies.find((p) => p.content_hash === digest)
    const app = apps[0].metadata
    if (!prior || prior.content_hash !== digest) {
      const id = app.app_id ?? 'unknown-' + hash(apps[0].key).slice(0, 10)
      const fileId = id.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 128)
      const file =
        duplicate?.file ??
        `policies/${slug(app.category ?? app.topics[0] ?? 'uncategorized')}/${slug(app.platform ?? 'unknown')}-${fileId}-${digest.slice(0, 20)}.md`
      const collected_at = new Date().toISOString()
      if (!duplicate) {
        const front = frontSchema.parse({
          ...Object.fromEntries(
            Object.keys(frontSchema.shape).map((k) => [k, app[k as keyof Metadata] ?? null])
          ),
          id: digest,
          privacy_policy_url: url,
          resolved_url: resolved,
          effective_date: doc.effective_date,
          language: doc.language,
          collected_at,
          content_hash: digest,
          document_type: 'privacy_policy',
          rights_status: rights.license,
        })
        this.pending = { file, text: '---\n' + stringify(front, { lineWidth: 0 }) + '---\n' + doc.body }
      }
      const version = policySchema.parse({
        url,
        version: (prior?.version ?? 0) + 1,
        content_hash: digest,
        file,
        collected_at,
        resolved_url: resolved,
        language: doc.language,
        effective_date: doc.effective_date,
        rights,
      })
      this.policies.push(version)
    }
    this.associate(
      this.apps.filter((a) => a.metadata.privacy_policy_url === url),
      this.policies.findLast((p) => p.url === url)!
    )
    this.failed = this.failed.filter((f) => f.url !== url)
  }
  reject(url: string, e: Issue) {
    const prev = this.failed.find((f) => f.url === url)
    const row = failureSchema.parse({
      url,
      status: e.status,
      reason: e.code,
      last_attempt: new Date().toISOString(),
      attempts: (prev?.attempts ?? 0) + 1,
    })
    if (prev) Object.assign(prev, row)
    else this.failed.push(row)
  }
  async validate() {
    for (const name of names)
      if ((await optional(join(this.root, name + '.jsonl'))) === null) throw new Issue('missing_index')
    const seen = new Map<string, string>(),
      versions = new Map<string, number>()
    const keys = new Set<string>()
    for (const a of this.apps) {
      if (a.key !== appKey(a.metadata) || keys.has(a.key)) throw new Issue('duplicate_or_invalid_app')
      keys.add(a.key)
      if (new Set(a.policies.map((p) => JSON.stringify(p))).size !== a.policies.length)
        throw new Issue('duplicate_relation')
      for (const ref of a.policies)
        if (
          !this.policies.some(
            (p) => p.url === ref.url && p.version === ref.version && p.content_hash === ref.content_hash
          )
        )
          throw new Issue('broken_relation')
    }
    for (const p of this.policies) {
      if (
        p.version !== (versions.get(p.url) ?? 0) + 1 ||
        p.rights.url !== p.url ||
        ![p.url, ...p.rights.redirects].includes(p.resolved_url)
      )
        throw new Issue('invalid_version_or_rights')
      versions.set(p.url, p.version)
      if (!this.apps.some((a) => a.policies.some((r) => r.url === p.url && r.version === p.version)))
        throw new Issue('unlinked_version')
      if (seen.has(p.content_hash) && seen.get(p.content_hash) !== p.file) throw new Issue('duplicate_body')
      if (!seen.has(p.content_hash)) {
        const { front, body } = readFront(await readFile(join(this.root, p.file), 'utf8'))
        if (
          hash(body) !== p.content_hash ||
          front.content_hash !== p.content_hash ||
          front.id !== p.content_hash ||
          !p.file.endsWith('-' + p.content_hash.slice(0, 20) + '.md') ||
          front.privacy_policy_url !== p.url ||
          front.resolved_url !== p.resolved_url ||
          front.rights_status !== p.rights.license ||
          front.collected_at !== p.collected_at ||
          front.language !== p.language ||
          front.effective_date !== p.effective_date
        )
          throw new Issue('document_mismatch')
        if (
          front.platform &&
          front.app_id &&
          !this.apps.some(
            (a) =>
              a.metadata.app_id === front.app_id &&
              a.metadata.platform === front.platform &&
              a.policies.some((r) => r.url === p.url && r.version === p.version)
          )
        )
          throw new Issue('front_app_mismatch')
        seen.set(p.content_hash, p.file)
      }
    }
    const dir = join(this.root, 'policies')
    if (await stat(dir).catch(() => null)) {
      const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.md'))
      if (files.some((f) => ![...seen.values()].includes('policies/' + f))) throw new Issue('orphan_file')
    }
    if (new Set(this.failed.map((f) => f.url)).size !== this.failed.length)
      throw new Issue('duplicate_failure')
    return this.stats()
  }
  stats() {
    const count = (items: (string | null)[]) =>
      Object.fromEntries(
        [...new Set(items.map((x) => x ?? 'unknown'))]
          .sort()
          .map((k) => [k, items.filter((i) => (i ?? 'unknown') === k).length])
      )
    const unique = [...new Map(this.policies.map((p) => [p.content_hash, p])).values()]
    const current = new Map(this.policies.map((p) => [p.url, p.content_hash]))
    const linked = this.apps.filter(
      (a) => a.metadata.privacy_policy_url && current.has(a.metadata.privacy_policy_url)
    )
    const inputs = new Set(
      this.apps.map((a) => a.metadata.privacy_policy_url).filter((s): s is string => !!s)
    )
    return {
      apps: this.apps.length,
      input_policy_urls: new Set(this.apps.map((a) => a.metadata.privacy_policy_url).filter(Boolean)).size,
      valid_policy_urls: current.size,
      markdown_files: unique.length,
      versions: this.policies.length,
      duplicate_policies:
        linked.length - new Set(linked.map((a) => current.get(a.metadata.privacy_policy_url!))).size,
      failed_or_review: this.failed.length,
      failure_statuses: count(this.failed.map((f) => f.status)),
      failure_reasons: count(this.failed.map((f) => f.reason)),
      pending_urls: [...inputs].filter((u) => !current.has(u) && !this.failed.some((f) => f.url === u))
        .length,
      languages: count(unique.map((p) => p.language)),
      categories: count(this.apps.map((a) => a.metadata.category)),
      topics: count(this.apps.flatMap((a) => a.metadata.topics)),
      storefronts: count(this.apps.map((a) => a.metadata.storefront)),
      platforms: count(this.apps.map((a) => a.metadata.platform)),
      apps_without_url: this.apps.filter((a) => !a.metadata.privacy_policy_url).length,
    }
  }
}
export async function report(path: string, data: unknown) {
  await mkdir(dirname(path), { recursive: true })
  await atomic(path, JSON.stringify(data, null, 2) + '\n')
}
