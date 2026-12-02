import { readPolicy } from '../collect.ts'
import { render } from '../render.ts'
import { Issue, type Permission } from '../model.ts'
import type { Network } from '../network.ts'
import { extractLegal } from '../extractor/legal.ts'

export async function fetchLegal(
  grant: Permission,
  language: string | null,
  options: { network: Network; checks: Map<string, Promise<void>>; browser: boolean }
) {
  let page = await readPolicy(grant, options.network, options.checks)
  try {
    return { page, docs: extractLegal(page, language, grant.document_base_url) }
  } catch (e) {
    if (!(e instanceof Issue) || e.code !== 'empty_static_body' || !options.browser || !grant.browser_assets)
      throw e
    page = await render(page, grant, options.network)
    return { page, docs: extractLegal(page, language, grant.document_base_url) }
  }
}
