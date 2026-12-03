import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { checkText, hash, Issue, type Permission } from '../model.ts'
import { optional, report } from '../store.ts'
import { readLegalFront, type Dataset } from '../storage/legal.ts'
import type { Checkpoint } from './progress.ts'
import { renderProgress } from './progress-markdown.ts'

const execute = promisify(execFile)
const branch = 'codex/collection-progress'
const target = 'refs/heads/' + branch
const oid = z.string().regex(/^[0-9a-f]{40,64}$/)
const receipt = z.strictObject({
  schema_version: z.literal(1),
  run_id: z.uuid(),
  created_at: z.iso.datetime(),
  commit: oid.nullable(),
  status: z.enum(['pending', 'committed', 'pushed']),
  error: z
    .string()
    .regex(/^[a-z_]+$/)
    .nullable(),
  files: z.array(
    z.strictObject({ path: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/), text: z.string() })
  ),
  published_files: z.array(z.string()).optional()
})
type Receipt = z.infer<typeof receipt>
export type PublicDocument = { id: string; evidence: string; notice: string; attribution: string }
async function git(cwd: string, args: string[], input?: string) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR'])
    delete (env as NodeJS.ProcessEnv)[key]
  const child = execute('git', ['-C', cwd, ...args], { env, timeout: 30000, maxBuffer: 8 * 1024 * 1024 })
  child.child.stdin?.on('error', () => {})
  child.child.stdin?.end(input)
  return (await child).stdout.trimEnd()
}
async function revision(pkg: string, ref: string) {
  try {
    return oid.parse(await git(pkg, ['rev-parse', '--verify', `${ref}^{commit}`]))
  } catch {
    return null
  }
}
// Only scheduling facts cross the publication boundary. Account IDs, raw task logs,
// third-party names and App-to-rank associations never enter a public projection.
const num = z.int().nonnegative()
const publicPosition = z
  .object({
    chart: z.string().regex(/^(us|cn)\.top-(free|paid)\.(all-apps|kids|\d{4})$/).nullable(),
    snapshot_id: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    storefront: z.enum(['us', 'cn']),
    rank: num.nullable()
  })
  .transform((p) => ({ ...p, chart_id: p.chart, app_id: null }))
const publicRow = z.object({
  public_summary: z.literal(true),
  run_id: z.uuid(),
  processed_apps: num,
  processed_regions: num,
  claimed_regions: num,
  new_privacy_documents: num,
  new_terms_documents: num,
  new_markdown: num,
  duplicate_documents: num,
  failed_regions: num,
  needs_review_regions: num,
  blocked_regions: num,
  remaining_charts: num,
  known_remaining_regions: num,
  remaining_regions: num.nullable(),
  charts_without_rankings: num,
  current_chart: publicPosition.in.shape.chart.nullable(),
  last_position: publicPosition.nullable(),
  resume_position: publicPosition.nullable(),
  stop_reason: z.string().regex(/^[a-z_]+$/)
})
const pretty = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
export class GitPublication {
  private pkg: string
  private dir: string
  private grants: () => Promise<Permission[]>
  constructor(pkg: string, grants: () => Promise<Permission[]> = async () => []) {
    this.pkg = pkg
    this.dir = join(pkg, 'data/state/git-publications')
    this.grants = grants
  }
  private path(id: string) {
    return join(this.dir, z.uuid().parse(id) + '.json')
  }
  async prepare(cp: Checkpoint, result: object, db: Dataset, candidates: string[]) {
    const id = cp.run_id
    if (await optional(this.path(id))) return
    const mask = <T extends Checkpoint['next_position']>(p: T) => p && { ...p, app_id: null, app_name: null }
    const state = {
      public_summary: true,
      schema_version: cp.schema_version,
      status: cp.status,
      run_id: id,
      updated_at: cp.updated_at,
      current: cp.current,
      charts: cp.charts,
      counts: cp.counts,
      remaining_charts: cp.remaining_charts,
      remaining_regions: cp.remaining_regions,
      new_documents: cp.new_documents,
      stop_reason: cp.stop_reason,
      integrity: cp.integrity,
      batch: {
        anchor: cp.batch.anchor,
        checks: cp.batch.checks,
        since_check: cp.batch.since_check,
        last_check: null
      },
      repairs: [],
      last_completed_app: mask(cp.last_completed_app),
      next_position: mask(cp.next_position),
      unfinished_app: mask(cp.unfinished_app),
      frozen_chart_position: cp.frozen_chart_position && { ...cp.frozen_chart_position, app_id: null },
      requires_local_dataset: cp.counts.app_storefronts > 0 || cp.charts.some((c) => c.snapshot_id !== null)
    }
    const row = publicRow.parse({ ...result, public_summary: true })
    if (row.run_id !== id) throw new Issue('invalid_publication_run')
    const files: Receipt['files'] = []
    function add(path: string, text: string) {
      files.push({ path, sha256: hash(checkText(text)), text })
    }
    add('PROGRESS.md', renderProgress(cp, true))
    add('data/state/checkpoint.json', pretty(state))
    add('data/state/runs.jsonl', JSON.stringify(row) + '\n')
    add(`reports/budget/${id}.json`, pretty(row))
    const documents: PublicDocument[] = []
    const permitted = new Map((await this.grants()).filter((g) => g.publication).map((g) => [g.url, g]))
    const ids = new Set(candidates)
    for (const app of db.apps.values())
      for (const s of app.document_sources) {
        if (!ids.has(s.content_hash) || s.source_url !== db.docs.get(s.content_hash)?.source_url) continue
        const g = permitted.get(s.source_url)
        if (
          !g?.publication ||
          !s.rights.publication ||
          g.publication.evidence !== s.rights.publication.evidence ||
          ![g.url, ...g.redirects].includes(s.resolved_url)
        )
          continue
        documents.push({ id: s.content_hash, ...g.publication, attribution: g.attribution })
        ids.delete(s.content_hash)
      }
    for (const doc of documents) {
      const file = `data/documents/${z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(doc.id)}.md`
      const text = await optional(join(this.pkg, file))
      if (!text || readLegalFront(text).front.id !== doc.id) throw new Issue('invalid_publication_document')
      add(file, text)
    }
    if (documents.length) add(`reports/budget/${id}-notices.json`, pretty(documents))
    await report(this.path(id), {
      schema_version: 1,
      run_id: id,
      created_at: cp.updated_at,
      status: 'pending',
      commit: null,
      error: null,
      files
    })
  }
  private async remoteTip(remote: string) {
    const tracking = `refs/remotes/${remote}/${branch}`
    const cached = await revision(this.pkg, tracking)
    // A new checkout may not have fetched the publication branch yet. Offline stops
    // can still make a local commit and retry the non-forced push when connectivity returns.
    try {
      const row = await git(this.pkg, ['ls-remote', '--refs', remote, target])
      if (!row) return null
      const tip = oid.parse(row.split('\t')[0])
      if (tip !== cached)
        await git(this.pkg, [
          'fetch',
          '--no-tags',
          '--no-recurse-submodules',
          remote,
          `${target}:${tracking}`
        ])
      return await revision(this.pkg, tracking)
    } catch {
      return cached
    }
  }
  private async commit(r: Receipt, remoteTip: string | null) {
    const ref = `refs/collector/checkpoints/${r.run_id}`
    const existing = await revision(this.pkg, ref)
    if (existing) return existing
    const base = remoteTip ?? (await revision(this.pkg, '@{upstream}'))
    if (!base) throw new Issue('git_upstream_unavailable')
    const repo = await git(this.pkg, ['rev-parse', '--show-toplevel'])
    const prefix = relative(await realpath(repo), await realpath(this.pkg))
    const dir = await mkdtemp(join(tmpdir(), 'collector-publication-'))
    const worktree = join(dir, 'worktree')
    let attached = false
    try {
      await git(this.pkg, ['worktree', 'add', '--detach', '--no-checkout', worktree, base])
      attached = true
      await git(worktree, ['read-tree', base])
      const blobs = new Map<string, string>()
      for (const f of r.files) {
        if (
          !(
            f.path === 'PROGRESS.md' ||
            f.path === 'data/state/checkpoint.json' ||
            f.path === 'data/state/runs.jsonl' ||
            f.path === `reports/budget/${r.run_id}.json` ||
            f.path === `reports/budget/${r.run_id}-notices.json` ||
            /^data\/documents\/[a-f0-9]{64}\.md$/.test(f.path)
          ) ||
          hash(checkText(f.text)) !== f.sha256
        )
          throw new Issue('invalid_publication_manifest')
        const path = join(prefix, f.path)
        let text = f.text
        if (f.path === 'data/state/runs.jsonl') {
          const rows = new Map<string, z.infer<typeof publicRow>>()
          // Carry forward only rows already published to this branch. Never import the local account ledger.
          if (remoteTip && (await git(worktree, ['ls-tree', base, '--', path]))) {
            const prior = await git(worktree, ['show', `${base}:${path}`])
            for (const line of prior.split('\n').filter(Boolean)) {
              const row = publicRow.parse(JSON.parse(line))
              rows.set(row.run_id, row)
            }
          }
          const current = publicRow.parse(JSON.parse(text))
          if (current.run_id !== r.run_id) throw new Issue('invalid_publication_run')
          rows.set(current.run_id, current)
          text = [...rows.values()].map((row) => JSON.stringify(row) + '\n').join('')
        }
        const blob = oid.parse(await git(worktree, ['hash-object', '-w', '--stdin'], text))
        blobs.set(path, blob)
        await git(worktree, ['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`])
      }
      await git(worktree, ['commit', '-m', `Record collection checkpoint ${r.run_id}`])
      const commit = oid.parse(await git(worktree, ['rev-parse', 'HEAD']))
      const paths = (await git(worktree, ['diff', '--name-only', '-z', base, commit]))
        .split('\0')
        .filter(Boolean)
      if ((await git(worktree, ['rev-parse', 'HEAD^'])) !== base || paths.some((p) => !blobs.has(p)))
        throw new Issue('unexpected_publication_paths')
      for (const [path, blob] of blobs) {
        if ((await git(worktree, ['ls-tree', 'HEAD', '--', path])) !== `100644 blob ${blob}\t${path}`)
          throw new Issue('unexpected_publication_content')
      }
      await git(this.pkg, ['update-ref', ref, commit, ''])
      return commit
    } finally {
      if (attached) await git(this.pkg, ['worktree', 'remove', '--force', worktree])
      await rm(dir, { recursive: true, force: true })
    }
  }
  private async checkCurrentRights(r: Receipt) {
    const documents = r.files.filter((f) => f.path.startsWith('data/documents/'))
    if (!documents.length) return
    const notices = r.files.find((f) => f.path === `reports/budget/${r.run_id}-notices.json`)
    const rows = z
      .array(z.strictObject({ id: oid, evidence: z.string(), attribution: z.string(), notice: z.string() }))
      .parse(JSON.parse(notices?.text ?? '[]'))
    const grants = await this.grants()
    for (const file of documents) {
      const front = readLegalFront(file.text).front
      const notice = rows.find((x) => x.id === front.id)
      const grant = grants.find((g) => g.url === front.source_url)
      if (
        !grant?.publication ||
        !notice ||
        grant.publication.evidence !== notice.evidence ||
        grant.publication.notice !== notice.notice ||
        grant.attribution !== notice.attribution ||
        ![grant.url, ...grant.redirects].includes(front.resolved_url)
      )
        throw new Issue('publication_rights_changed')
    }
  }
  async retry() {
    await mkdir(this.dir, { recursive: true })
    const pending: Receipt[] = []
    for (const name of await readdir(this.dir)) {
      if (!name.endsWith('.json')) continue
      const r = receipt.parse(JSON.parse((await optional(join(this.dir, name)))!))
      if (name !== r.run_id + '.json') throw new Issue('invalid_publication_manifest')
      if (r.status !== 'pushed') pending.push(r)
    }
    const results = []
    for (const r of pending.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      try {
        await this.checkCurrentRights(r)
        const head = await git(this.pkg, ['symbolic-ref', '--quiet', 'HEAD'])
        const remote = await git(this.pkg, ['for-each-ref', '--format=%(upstream:remotename)', head])
        if (!/^[a-zA-Z0-9][\w.-]*$/.test(remote)) throw new Issue('git_upstream_unavailable')
        const tip = await this.remoteTip(remote)
        r.commit = await this.commit(r, tip)
        r.status = 'committed'
        r.error = null
        await report(this.path(r.run_id), r)
        await this.checkCurrentRights(r)
        const alreadyPublished =
          tip &&
          (await git(this.pkg, ['merge-base', '--is-ancestor', r.commit, tip]).then(
            () => true,
            () => false
          ))
        if (!alreadyPublished)
          await git(this.pkg, ['push', '--no-follow-tags', remote, `${r.commit}:${target}`])
        r.status = 'pushed'
        r.published_files = r.files.map((f) => f.path)
        r.files = []
      } catch (e) {
        r.error = e instanceof Issue ? e.code : r.commit ? 'git_push_failed' : 'git_commit_failed'
      }
      await report(this.path(r.run_id), r)
      results.push({ run_id: r.run_id, branch, commit: r.commit, status: r.status, error: r.error })
      if (r.error) break
    }
    return results
  }
}
