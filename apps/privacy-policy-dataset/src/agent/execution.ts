import { load } from 'cheerio'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { markdownLinks, selectedHtml, whitespace } from '../extract.ts'
import { extractLegal, type LegalText } from '../extractor/legal.ts'
import { checkText, hash, Issue } from '../model.ts'
import { compareBlocks } from '../quality.ts'
import { extractionPlan, type Plan } from './schema.ts'
import { markdown, type Block, type PageSnapshot } from './snapshot.ts'

// A second Markdown parser checks text (including punctuation/case), structural landmarks
// and link destinations in their original order, independently of the HTML converter.
function signature(html: string, base: string) {
  const $ = load(html)
  $('img').each((_, el) => {
    $(el).replaceWith($('<span>').text($(el).attr('alt') ?? ''))
  })
  $('br').replaceWith(' ')
  $('p,div,h1,h2,h3,h4,h5,h6,li,ul,ol,table,tr,td,th,pre,blockquote,summary,details,section,address,dt,dd')
    .before(' ')
    .after(' ')
  const text = $('body').text().replace(/\s+/gu, ' ').trim()
  const structure = $('h1,h2,h3,h4,h5,h6,ol,ul,li,table,tr,td,th,pre,blockquote')
    .toArray()
    .flatMap((el) => {
      // Markdown inserts a synthetic, empty header row for a source table without headings.
      if (
        $(el).is('tr,th') &&
        $(el).closest('tr').find('td').length === 0 &&
        !$(el).closest('tr').text().trim()
      )
        return []
      return [el.name === 'ol' ? `ol:${$(el).attr('start') ?? '1'}` : el.name]
    })
  const links = $('a[href]')
    .toArray()
    .map((el) => [$(el).text(), new URL($(el).attr('href')!, base).href])
  return { text, structure: JSON.stringify(structure), links: JSON.stringify(links) }
}

function selectedSource(s: PageSnapshot, blocks: Block[]) {
  if (s.receipt.format === 'html') return blocks.map((b) => b.structure).join('\n')
  let previous: Block | undefined
  return blocks
    .map((b) => {
      const gap = previous ? s.raw.slice(previous.end, b.start) : ''
      previous = b
      return (/^\s*$/.test(gap) ? gap : '\n\n') + b.structure
    })
    .join('')
}

export function bindPlan(s: PageSnapshot, raw: Plan, requireScoped = false) {
  const p = extractionPlan.parse(raw)
  for (const k of [
    'app_id',
    'storefront',
    'source_url',
    'resolved_url',
    'snapshot_hash',
    'snapshot_id'
  ] as const)
    if (p[k] !== s.receipt[k]) throw new Issue('stale_or_mismatched_plan')
  function local(id: string) {
    const prefix = `${s.receipt.snapshot_id}/`
    if (id.startsWith(prefix)) return id.slice(prefix.length)
    if (id.includes('/') || requireScoped) throw new Issue('use_current_snapshot_block_refs')
    return id
  }
  return {
    ...p,
    selected_block_ids: p.selected_block_ids.map(local),
    excluded_block_ids: p.excluded_block_ids.map(local),
    evidence: p.evidence.map((e) => ({ ...e, block_id: local(e.block_id) }))
  }
}

// An omitted CommonMark definition can turn an intact-looking citation into plain text.
function checkDefinitions(s: PageSnapshot, blocks: Block[]) {
  const selectedOffsets = new Set(blocks.map((b) => b.start))
  const firstDefinitionSelected = new Map<string, boolean>()
  const references = new Set<string>()
  type Part = { type: string; identifier?: string; children?: Part[] }
  function visit(node: Part, selected: boolean) {
    if (node.type === 'definition' && node.identifier && !firstDefinitionSelected.has(node.identifier))
      firstDefinitionSelected.set(node.identifier, selected)
    if (selected && node.identifier && ['linkReference', 'imageReference'].includes(node.type))
      references.add(node.identifier)
    node.children?.forEach((child) => visit(child, selected))
  }
  for (const node of fromMarkdown(s.raw).children)
    visit(node, selectedOffsets.has(node.position?.start.offset))
  if ([...references].some((id) => !firstDefinitionSelected.get(id)))
    throw new Issue('missing_reference_definition')
}

export function executePlans(s: PageSnapshot, input: Plan[]) {
  const claimed = new Set<string>(),
    slots = new Set<string>()
  return input.map((raw) => {
    const p = bindPlan(s, raw)
    const selected = new Set(p.selected_block_ids),
      all = new Set([...selected, ...p.excluded_block_ids])
    if (
      selected.size !== p.selected_block_ids.length ||
      all.size !== selected.size + p.excluded_block_ids.length ||
      all.size !== s.blocks.length ||
      !s.blocks.every((b) => all.has(b.id))
    )
      throw new Issue('invalid_block_partition')
    for (const id of selected) {
      if (claimed.has(id)) throw new Issue('overlapping_plans')
      claimed.add(id)
    }
    if (
      !['type', 'scope'].every((key) => p.evidence.some((e) => e.purpose === key)) ||
      p.evidence.some((e) => !selected.has(e.block_id))
    )
      throw new Issue('missing_source_evidence')
    const blocks = s.blocks.filter((b) => selected.has(b.id))
    if (s.receipt.format === 'markdown') checkDefinitions(s, blocks)
    const source = selectedSource(s, blocks),
      html = s.receipt.format === 'html'
    const body = checkText(
      whitespace(
        html
          ? selectedHtml(source, s.base)
          : s.receipt.format === 'markdown'
            ? markdownLinks(source, s.base)
            : source
      )
    )
    if (!body.trim()) throw new Issue('empty_selection')
    const sourceHtml = html ? source : markdown.render(source)
    const a = signature(sourceHtml, s.base),
      b = signature(markdown.render(body), s.base)
    const parts = load(sourceHtml)
    const visible = parts('body').text().replace(/\s+/g, ' ').trim()
    for (const value of [p.title, p.effective_date, p.last_updated_date])
      if (value && !visible.includes(value)) throw new Issue('metadata_absent_from_source')
    if (
      p.title &&
      !parts('h1,h2,h3,h4,h5,h6,p,div,strong')
        .toArray()
        .some((n) => parts(n).text().replace(/\s+/g, ' ').trim() === p.title) &&
      blocks[0].text.trim() !== p.title
    )
      throw new Issue('title_not_source_heading')
    let slot: string = input.length === 1 ? 'whole' : p.document_type
    if (input.filter((other) => other.document_type === p.document_type).length > 1) {
      if (!p.language) throw new Issue('ambiguous_document_slot')
      slot += '.' + p.language.toLowerCase().replace(/,\s*/g, '+')
    }
    if (slots.has(slot)) throw new Issue('ambiguous_document_slot')
    slots.add(slot)
    const doc: LegalText = {
      body,
      title: p.title,
      language: p.language,
      effective_date: p.effective_date,
      last_updated_date: p.last_updated_date,
      document_type: p.document_type,
      included_types: p.included_types,
      slot
    }
    const result = {
      content_hash: hash(body),
      ...compareBlocks(source, html, body),
      text_matches: a.text === b.text,
      structure_matches: a.structure === b.structure,
      links_match: a.links === b.links
    }
    return { doc, result, first_block_id: blocks[0].id, last_block_id: blocks.at(-1)!.id }
  })
}
export const faithful = (r: ReturnType<typeof executePlans>[number]['result']) =>
  r.source_blocks > 0 && r.unmatched_blocks === 0 && r.text_matches && r.structure_matches && r.links_match

export function baseline(s: PageSnapshot, lang: string | null, plans: Plan[] = []) {
  try {
    const documents = extractLegal(s.page, lang, s.base).map((d) => ({ ...d, content_hash: hash(d.body) }))
    const extracted = executePlans(s, plans)
    const comparison = plans.map((p, i) => {
      const agent = extracted[i]
      const traditional = documents.find((d) => d.document_type === p.document_type) ?? documents[0]
      function compare(body: string) {
        const corpus = signature(markdown.render(body), s.base).text
        const matched = (b: Block) => {
          const text = signature(
            s.receipt.format === 'html' ? b.structure : markdown.render(b.structure),
            s.base
          ).text
          return text ? corpus.includes(text) : null
        }
        return {
          missing_selected_blocks: s.blocks
            .filter((b) => p.selected_block_ids.includes(b.id) && matched(b) === false)
            .map((b) => b.id),
          excluded_text_present: s.blocks
            .filter((b) => p.excluded_block_ids.includes(b.id) && matched(b) === true)
            .map((b) => b.id)
        }
      }
      return {
        selected_blocks: p.selected_block_ids.length,
        excluded_blocks: p.excluded_block_ids.length,
        agent: {
          hash: agent.result.content_hash,
          type: p.document_type,
          scope: p.scope,
          ...compare(agent.doc.body)
        },
        traditional: {
          hash: traditional.content_hash,
          type: traditional.document_type,
          scope: null,
          ...compare(traditional.body)
        }
      }
    })
    return { documents, comparison, reason: null }
  } catch (e) {
    return {
      documents: [],
      comparison: [],
      reason: e instanceof Issue ? e.code : 'traditional_extraction_failed'
    }
  }
}
