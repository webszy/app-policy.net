import { readPolicy } from '../collect.ts'
import { render } from '../render.ts'
import { Issue, type Permission, type SourceAccess } from '../model.ts'
import type { Network, Page } from '../network.ts'
import { extractLegal } from '../extractor/legal.ts'

type AccessOptions = { network: Network; restricted?: SourceAccess[] }
type FetchOptions = AccessOptions & { checks: Map<string, Promise<void>>; browser: boolean }

export async function readLegalPage(grant: Permission, options: FetchOptions) {
  const page = await readPolicy(
    grant,
    options.network,
    options.checks,
    (url) => !options.restricted?.some((r) => r.url === url && !r.allow_fetch)
  )
  if (options.restricted?.some((r) => r.url === page.url)) throw new Issue('document_permission_unverified')
  return page
}

export async function renderLegalPage(page: Page, grant: Permission, options: AccessOptions) {
  if (options.restricted?.some((r) => r.url === page.url || grant.browser_assets?.includes(r.url)))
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
