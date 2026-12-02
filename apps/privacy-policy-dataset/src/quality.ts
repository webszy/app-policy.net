import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { load } from 'cheerio'
import MarkdownIt from 'markdown-it'
import { hash, Issue, type Permission } from './model.ts'
import { decode } from './extract.ts'
import { readDocument } from './collect.ts'
import type { Network } from './network.ts'
import { readFront, type Store } from './store.ts'

const markdown = new MarkdownIt({ html: true })
const letters = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]/gu, '')

// A second parser checks visible text independently of Turndown and Readability.
// Counts concern text retention; a match alone cannot establish legal meaning.
export function compareBlocks(source: string, isHtml: boolean, body: string) {
  const $ = load(isHtml ? source : markdown.render(source))
  $(
    'script,style,nav,[role=navigation],button,svg,.cookie-banner,#cookie-banner,#onetrust-banner-sdk,.advertisement'
  ).remove()
  const rendered = load(markdown.render(body))
  const corpus = letters(rendered('body').text())
  const blocks = $('body')
    .find('p,h1,h2,h3,h4,h5,h6,li,td,th,pre,address,dt,dd')
    .toArray()
    .map((node) => letters($(node).text()))
    .filter((text) => text.length >= 4)
  for (const node of $('footer,[role=contentinfo]').find('*').addBack().toArray()) {
    if ($(node).children().length) continue
    const text = $(node).text()
    if (
      /©|copyright|all rights reserved|data protection officer/i.test(text) &&
      !blocks.includes(letters(text))
    )
      blocks.push(letters(text))
  }
  if (!blocks.length) {
    const text = letters($('body').text())
    if (text) blocks.push(text)
  }
  return {
    source_blocks: blocks.length,
    unmatched_blocks: blocks.filter((text) => !corpus.includes(text)).length,
  }
}
export async function compareSources(
  store: Store,
  grants: Permission[],
  network: Network,
  limit: number,
  browser = false
) {
  const checks = new Map<string, Promise<void>>()
  const current = [...new Map(store.policies.map((p) => [p.url, p])).values()].slice(0, limit)
  const results = []
  for (const record of current) {
    try {
      const grant = grants.find((g) => g.url === record.url)
      if (!grant) throw new Issue('rights_not_reviewed')
      const { page, doc: normalized } = await readDocument(grant, network, checks, record.language, browser)
      const { body } = readFront(await readFile(join(store.root, record.file), 'utf8'))
      const html =
        /html/i.test(page.headers['content-type'] ?? '') || /\.html?$/i.test(new URL(page.url).pathname)
      const compared = compareBlocks(decode(page), html, body)
      const liveHash = hash(normalized.body)
      results.push({
        url: record.url,
        version: record.version,
        file: record.file,
        content_hash: record.content_hash,
        live_hash: liveHash,
        status:
          liveHash !== record.content_hash
            ? 'source_changed'
            : !compared.source_blocks || compared.unmatched_blocks
              ? 'needs_review'
              : 'matched',
        ...compared,
      })
    } catch (e) {
      results.push({
        url: record.url,
        file: record.file,
        version: record.version,
        status: 'needs_review',
        reason: e instanceof Issue ? e.code : 'comparison_failed',
      })
    }
  }
  return { checked: results.length, matched: results.filter((r) => r.status === 'matched').length, results }
}
