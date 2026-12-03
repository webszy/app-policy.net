import { readPolicy } from '../collect.ts'
import { render } from '../render.ts'
import { Issue, type Permission, type SourceAccess } from '../model.ts'
import type { Network, Page } from '../network.ts'
import { extractLegal } from '../extractor/legal.ts'
import { coversSite, discoveryDenied, documentGrant, fetchDenied, websiteAccess } from '../sources/policy.ts'
import type { Settings } from '../validators/legal.ts'

type AccessOptions = { network: Network; restricted?: SourceAccess[]; sites?: Settings['website_permissions'] }
type FetchOptions = AccessOptions & { checks: Map<string, Promise<void>>; browser: boolean }

export async function readDiscoveryPage(url: string, options: AccessOptions & { grants?: Permission[] }) {
  const sites = options.sites ?? []
  const allowed = (target: string) => !discoveryDenied(target, sites, options.restricted)
  if (!allowed(url)) throw new Issue('source_permission_denied')
  const rights = options.grants?.find(g => g.url === url) ?? options.restricted?.find(g => g.url === url)
  if (rights) return readPolicy(rights, options.network, new Map(), allowed)
  const site = websiteAccess(url, sites, options.restricted)
  return options.network.read(url, target => allowed(target) && (coversSite(site, target) || site.redirects.includes(target)))
}
export async function readLegalPage(grant: Permission, options: FetchOptions) {
  const page = await readPolicy(
    grant,
    options.network,
    options.checks,
    (url) => !fetchDenied(url, options.restricted)
  )
  if (!documentGrant(grant.url, page.url, [grant], options.restricted)) throw new Issue('document_permission_unverified')
  return page
}

export async function renderLegalPage(page: Page, grant: Permission, options: AccessOptions) {
  if (options.restricted?.some(r => r.url === page.url || grant.browser_assets?.includes(r.url)))
    throw new Issue('browser_asset_permission_denied')
  return render(page, grant, options.network)
}

export async function fetchLegal(grant: Permission, language: string | null, options: FetchOptions) {
  let page = await readLegalPage(grant, options)
  try {
    return { page, docs: extractLegal(page, language, grant.document_base_url) }
  } catch (e) {
    if (!(e instanceof Issue) || e.code !== 'empty_static_body' || !options.browser || !grant.browser_assets)
      throw e
    page = await renderLegalPage(page, grant, options)
    return { page, docs: extractLegal(page, language, grant.document_base_url) }
  }
}
