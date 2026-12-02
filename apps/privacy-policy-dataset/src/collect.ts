import { extract } from './extract.ts'
import { createHash } from 'node:crypto'
import { Issue, type App, type Permission } from './model.ts'
import { Network } from './network.ts'
import { render } from './render.ts'
import { matches, type Filters } from './sources.ts'
import { Store } from './store.ts'

type Options = Filters & {
  resume: boolean
  retry: boolean
  concurrency: number
  dryRun: boolean
  browser: boolean
}
export async function readPolicy(
  grant: Pick<Permission, 'url' | 'redirects' | 'license_check'>,
  network: Network,
  licenseChecks: Map<string, Promise<void>>,
  allowed: (url: string) => boolean = () => true
) {
  const check = grant.license_check
  if (check) {
    const key = JSON.stringify(check)
    if (!licenseChecks.has(key))
      licenseChecks.set(
        key,
        network
          .read(check.url, (u) => u === check.url && allowed(u))
          .then((response) => {
            if (createHash('sha256').update(response.bytes).digest('hex') !== check.sha256)
              throw new Issue('license_changed')
          })
      )
    await licenseChecks.get(key)
  }
  return network.read(grant.url, (s) => allowed(s) && (s === grant.url || grant.redirects.includes(s)))
}
export async function readDocument(
  grant: Permission,
  network: Network,
  checks: Map<string, Promise<void>>,
  language: string | null,
  browser: boolean
) {
  let page = await readPolicy(grant, network, checks)
  try {
    return { page, doc: extract(page, language, grant.document_base_url) }
  } catch (err) {
    if (!(err instanceof Issue) || err.code !== 'empty_static_body' || !browser || !grant.browser_assets)
      throw err
    page = await render(page, grant, network)
    return { page, doc: extract(page, language, grant.document_base_url) }
  }
}
export async function collect(store: Store, grants: Permission[], network: Network, o: Options) {
  const groups = new Map<string, App[]>()
  for (const a of store.apps) {
    const url = a.metadata.privacy_policy_url
    if (!url || (o.source && a.source !== o.source) || !matches(a.metadata, o)) continue
    const group = groups.get(url) ?? []
    group.push(a)
    groups.set(url, group)
  }
  const jobs = Array.from(groups)
    .filter(([url, apps]) => {
      const failed = store.failed.some((f) => f.url === url)
      if (o.retry) return failed
      if (!o.resume) return true
      const last = store.policies.findLast((p) => p.url === url)
      return (
        !failed &&
        (!last || apps.some((a) => !a.policies.some((p) => p.url === url && p.version === last.version)))
      )
    })
    .slice(0, o.limit)
  if (o.dryRun) return { planned_urls: jobs.length }
  let writes = Promise.resolve()
  const licenseChecks = new Map<string, Promise<void>>()
  function commit(edit: () => void) {
    writes = writes.then(async () => {
      edit()
      await store.save()
    })
    return writes
  }
  async function consume() {
    for (let item = jobs.shift(); item; item = jobs.shift()) {
      const [url, apps] = item
      const grant = grants.find((g) => g.url === url)
      let update: () => void
      try {
        if (!grant) throw new Issue('rights_not_reviewed')
        const last = store.policies.findLast((p) => p.url === url)
        if (o.resume && !o.retry && last) update = () => store.associate(apps, last)
        else {
          const language = apps.find((a) => a.metadata.language)?.metadata.language ?? null
          const { page, doc } = await readDocument(grant, network, licenseChecks, language, o.browser)
          update = () => store.accept(apps, url, page.url, doc, grant)
        }
      } catch (error) {
        const e = error instanceof Issue ? error : new Issue('processing_error', 'failed')
        update = () => store.reject(url, e)
      }
      await commit(update)
    }
  }
  const planned = jobs.length
  await Promise.all(Array.from({ length: Math.min(o.concurrency, planned) }, consume))
  return { processed_urls: planned, ...store.stats() }
}
