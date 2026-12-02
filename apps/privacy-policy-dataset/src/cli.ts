import { parseArgs } from 'node:util'
import { dirname, isAbsolute, resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { Issue, permission } from './model.ts'
import { Network, safeTransport } from './network.ts'
import { discover, imported, matches, sourceApproval } from './sources.ts'
import { exclusive, report, Store } from './store.ts'
import { collect } from './collect.ts'
import { compareSources } from './quality.ts'

const pkg = dirname(dirname(fileURLToPath(import.meta.url)))
// pnpm runs the command in the package; user-supplied paths are relative to the caller.
const fromCaller = (p: string) => (isAbsolute(p) ? p : resolve(process.env.INIT_CWD ?? process.cwd(), p))
async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      source: { type: 'string' },
      storefront: { type: 'string' },
      category: { type: 'string' },
      keyword: { type: 'string' },
      limit: { type: 'string' },
      concurrency: { type: 'string' },
      resume: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      input: { type: 'string' },
      rights: { type: 'string' },
      'source-approvals': { type: 'string' },
      data: { type: 'string' },
      report: { type: 'string' },
      browser: { type: 'boolean' },
      dns: { type: 'string' },
      'compare-source': { type: 'boolean' },
    },
  })
  const command = positionals[0]
  if (
    positionals.length !== 1 ||
    !['import', 'discover', 'fetch', 'retry', 'validate', 'stats'].includes(command)
  )
    throw new Issue('unknown_command')
  const root = v.data ? fromCaller(v.data) : resolve(pkg, 'data')
  const filters = {
    source: v.source,
    storefront: v.storefront,
    category: v.category,
    keyword: v.keyword,
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .parse(v.limit ?? 1000),
  }
  const concurrency = z.coerce
    .number()
    .int()
    .min(1)
    .max(12)
    .parse(v.concurrency ?? 2)
  const dns = z.enum(['system', 'public-doh']).parse(v.dns ?? 'system')
  const network = new Network(safeTransport(dns === 'public-doh'), v.source === 'apple-search' ? 3200 : 1100)
  const dryRun = Boolean(v['dry-run'])
  const store = new Store(root)
  const work = async () => {
    await store.load(!dryRun)
    if (command === 'validate' && !v['compare-source']) return { verified: true, ...(await store.validate()) }
    if (command === 'stats') {
      const stats = store.stats()
      if (!dryRun)
        await report(v.report ? fromCaller(v.report) : resolve(dirname(root), 'reports', 'stats.json'), stats)
      return stats
    }
    if (command === 'import' || command === 'discover') {
      let rows
      if (command === 'import') {
        if (!v.input) throw new Issue('input_required')
        rows = (await imported(fromCaller(v.input)))
          .filter((a) => matches(a, filters))
          .slice(0, filters.limit)
      } else {
        const approved = v['source-approvals']
          ? z
              .array(sourceApproval)
              .parse(JSON.parse(await readFile(fromCaller(v['source-approvals']), 'utf8')))
          : []
        if (dryRun && v.source && v.source !== 'catalog')
          return {
            source: v.source,
            approved: approved.some((x) => x.source === v.source),
            limit: filters.limit,
          }
        rows = await discover(filters, network, approved, resolve(pkg, 'sources/catalog.jsonl'))
      }
      const before = store.apps.length
      for (const a of rows) store.add(a, v.source ?? (command === 'import' ? 'manual' : 'catalog'))
      if (!dryRun) await store.save()
      return { input_records: rows.length, new_apps: store.apps.length - before, dry_run: dryRun }
    }
    const rights = z
      .array(permission)
      .parse(
        JSON.parse(
          await readFile(v.rights ? fromCaller(v.rights) : resolve(pkg, 'sources/rights.json'), 'utf8')
        )
      )
    if (new Set(rights.map((g) => g.url)).size !== rights.length) throw new Issue('duplicate_grant')
    if (command === 'validate') {
      await store.validate()
      if (dryRun)
        return { planned_urls: Math.min(filters.limit, new Set(store.policies.map((p) => p.url)).size) }
      const quality = await compareSources(store, rights, network, filters.limit, Boolean(v.browser))
      await report(
        v.report ? fromCaller(v.report) : resolve(dirname(root), 'reports', 'quality.json'),
        quality
      )
      if (quality.matched !== quality.checked) process.exitCode = 2
      return { checked: quality.checked, matched: quality.matched }
    }
    return collect(store, rights, network, {
      ...filters,
      concurrency,
      dryRun,
      resume: Boolean(v.resume),
      retry: command === 'retry',
      browser: Boolean(v.browser),
    })
  }
  const result = dryRun ? await work() : await exclusive(root, work)
  console.log(JSON.stringify(result, null, 2))
}
main().catch((e) => {
  // Avoid printing remote bodies, CLI inputs or HTTP headers on failure.
  console.error(
    e instanceof Issue
      ? e.code
      : e instanceof z.ZodError
        ? 'invalid_data_or_options'
        : /^(Invalid (?:JSON on input line|metadata on input record) \d+)$/.test(e.message)
          ? e.message
          : `command_failed (${e.code ?? e.name})`
  )
  process.exitCode = 1
})
