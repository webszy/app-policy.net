import { load } from 'cheerio'
import { Readability } from '@mozilla/readability'
import { JSDOM } from 'jsdom'
import Turndown from 'turndown'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { parse as parseYaml } from 'yaml'
import { canonical, checkText, Issue } from './model.ts'
import type { Page } from './network.ts'

const policyTitle =
  /privacy (?:policy|notice|statement|information|practices)|data protection (?:policy|notice|statement)|隐私(?:政策|声明|协议)|隱私(?:權政策|政策|聲明)|datenschutzerklärung|politique de confidentialité|política de privacidad/i
const legalText =
  /(?:personal|your|user|collect|store|share|access|transmit|process|privacy).{0,45}(?:information|data|collect|privacy|tracking|location|device)|(?:data|information).{0,50}(?:collect|process|stor|shar|transmi|remain|privac)|(?:个人|個人|收集|处理|蒐集).{0,20}(?:信息|数据|資料)|personenbezogenen? daten|données personnelles|datos personales/is
const badTitle =
  /^(?:404|page not found|not found|home(?:page)?|sign in|log in|login|access denied|just a moment|terms (?:of (?:service|use)|and conditions))\b/i
const chrome =
  'nav,[role=navigation],[role=banner],[role=contentinfo],.cookie-banner,#cookie-banner,#onetrust-banner-sdk,.advertisement,.sidebar,.share-buttons,.social-share,.recommended,[data-cookie-banner]'
const legalNotice =
  /©|copyright|all rights reserved|effective date|legal notice|data protection officer|免责声明|法律声明|版权所有|生效日期|公司地址|联系方式/i

function link(value: string, base: string) {
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    throw new Issue('invalid_body_link')
  }
  if (['mailto:', 'tel:'].includes(url.protocol)) return checkText(url.href)
  canonical(url.href)
  return url.href
}

function converter() {
  const td = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' })
  td.addRule('tables', {
    filter: 'table',
    replacement: (_content, node) => {
      const rows = Array.from(node.querySelectorAll('tr')).map((row) =>
        Array.from(row.cells).map((cell) => {
          if (cell.colSpan !== 1 || cell.rowSpan !== 1 || cell.querySelector('table,ul,ol'))
            throw new Issue('complex_table')
          return td.turndown(cell.innerHTML).trim().replaceAll('|', '\\|').replace(/\n+/g, '<br>')
        })
      )
      if (!rows.length || !rows[0].length || rows.some((r) => r.length !== rows[0].length))
        throw new Issue('complex_table')
      if (!node.querySelector('tr')?.querySelector('th')) rows.unshift(rows[0].map(() => ''))
      rows.splice(
        1,
        0,
        rows[0].map(() => '---')
      )
      const caption = node.querySelector('caption')
      return (
        '\n\n' +
        (caption ? td.turndown(caption.innerHTML) + '\n\n' : '') +
        rows.map((cells) => '| ' + cells.join(' | ') + ' |').join('\n') +
        '\n\n'
      )
    }
  })
  return td
}

// Convert an already chosen range, without applying the traditional page/heading heuristics.
export function selectedHtml(html: string, base: string) {
  const $ = load(html, {}, false)
  if ($('ol[reversed],ol[type]:not([type="1"]),ol > li[value]').length)
    throw new Issue('complex_list_numbering')
  $('a[href]').each((_i, n) => {
    $(n).attr('href', link($(n).attr('href')!, base))
  })
  $('img').each((_i, n) => {
    $(n).replaceWith($('<span>').text($(n).attr('alt') ?? ''))
  })
  return converter().turndown($.html())
}

function htmlBody(
  raw: string,
  url: string,
  titlePattern: RegExp,
  rejectedTitle: RegExp,
  substantive: RegExp
) {
  const $ = load(raw)
  if (
    $('meta[name]')
      .toArray()
      .some(
        (n) =>
          /^(?:robots|privacypolicydataset)$/i.test($(n).attr('name') ?? '') &&
          /\b(?:noarchive|noindex|none)\b/i.test($(n).attr('content') ?? '')
      )
  )
    throw new Issue('archiving_restricted')
  const displayTitle = $('h1').first().text().trim()
  const pageTitle = $('title').text().trim()
  const title = [displayTitle, pageTitle].find((s) => titlePattern.test(s)) ?? displayTitle
  if (
    [displayTitle, pageTitle].some((s) => rejectedTitle.test(s)) ||
    $('input[type=password],iframe[src*="captcha"],form[id*="challenge"]').length
  )
    throw new Issue('access_or_non_policy')
  $('script,style,template,noscript,iframe,svg,button,a.brand[href],a.back-link[href]').remove()
  $(chrome + ',header,footer,aside').each((_i, el) => {
    const tag = $(el)
    const inside = tag.closest('main,article,[role=main]').length
    if (tag.is('header') && tag.find('h1').length && titlePattern.test(tag.text())) {
      tag.find('nav').remove()
      return
    }
    if (
      tag.is('footer,aside,[role=contentinfo]') &&
      (tag.find('address,a[href^="mailto:"]').length || legalNotice.test(tag.text()))
    )
      return
    if (
      inside &&
      (tag.is('header') || /(?:contact|copyright|effective|legal|privacy officer|@)/i.test(tag.text())) &&
      !tag.is('nav')
    )
      return
    if (tag.is('footer,aside,header') && substantive.test(tag.text()) && tag.find('p').length) return
    tag.remove()
  })
  const declared = $('html').attr('lang') ?? null
  // Prefer the publisher's boundary. Readability is a fallback for unlabelled pages.
  const explicit = $('main,article,[role=main]').filter(
    (_i, e) => !$(e).parents('main,article,[role=main]').length
  )
  if (explicit.length > 1 && (!titlePattern.test(title) || $('main').length !== 1))
    throw new Issue('ambiguous_main')
  let section = explicit.first()
  if (section.length && titlePattern.test(title)) {
    const outside = $('body')
      .find('p,li,h1,address,footer,[role=contentinfo]')
      .toArray()
      .some(
        (n) =>
          !$(n).parents().toArray().includes(section[0]) &&
          ($(n).text().trim().length > 18 || legalNotice.test($(n).text()))
      )
    if (explicit.length > 1 || outside) section = $('body')
  }
  if (!section.length) {
    const body = $('body')
    if (!body.find('h1,h2,p,li').length || body.text().trim().length < 70)
      throw new Issue('empty_static_body')
    const dom = new JSDOM($.html(), { url })
    const article = new Readability(dom.window.document, { charThreshold: 60 }).parse()
    dom.window.close()
    // Keep short legal clauses that Readability might leave behind.
    if (article?.content) {
      const extracted = load(article.content).text().replace(/\s+/g, ' ')
      const missing = body
        .find('p,li,tr')
        .toArray()
        .some((n) => {
          const s = $(n).text().replace(/\s+/g, ' ').trim()
          return s.length > 20 && !extracted.includes(s)
        })
      const recovered = load('<main>' + article.content + '</main>')
      const headings = body.find('h1,h2,h3,h4,h5,h6').toArray()
      const changedHeadings = headings.some(
        (h) =>
          !recovered(h.name)
            .toArray()
            .some((n) => recovered(n).text().trim() === $(h).text().trim())
      )
      if (!missing && !changedHeadings) section = recovered('main')
    }
    if (!section.length) section = body
  }
  if (section.text().trim().length < 45) throw new Issue('empty_static_body')
  const first = section.find('h1,h2').first().text().trim()
  const heading = [first, title].find((s) => titlePattern.test(s)) ?? first
  if (rejectedTitle.test(first) || !titlePattern.test(heading)) throw new Issue('non_policy_title')
  if (
    section
      .find('[rowspan],[colspan]')
      .toArray()
      .some((n) => Number($(n).attr('rowspan') ?? 1) > 1 || Number($(n).attr('colspan') ?? 1) > 1)
  )
    throw new Issue('complex_table')
  const base = $('base[href]').first().attr('href')
  const baseUrl = base ? link(base, url) : url
  let body = selectedHtml(section.html() ?? '', baseUrl)
  if (
    !titlePattern.test(body.split('\n').slice(0, 3).join(' ')) &&
    titlePattern.test(title) &&
    !section.find('h1').length
  )
    body = '# ' + title + '\n\n' + body
  return { body, language: declared, heading }
}

// Patch only link destinations in Markdown, leaving the author's text, list
// numbering, emphasis, indentation and fenced examples intact.
export function markdownLinks(body: string, base: string) {
  const edits: { start: number; end: number; text: string }[] = []
  type Part = {
    type: string
    url?: string
    value?: string
    children?: Part[]
    position?: { start: { offset?: number }; end: { offset?: number } }
  }
  function visit(n: Part) {
    if (n.type === 'html' && n.value && n.position && !/^<br\s*\/?>$/i.test(n.value)) {
      // CommonMark groups an HTML heading and adjacent plain lines into one
      // block. Convert just the heading, preserving the author's following text.
      const replaced = n.value.replace(
        /<h([1-6])(?:\s+align=["'](?:left|center|right)["'])?\s*>([^<>]+)<\/h\1>/gi,
        (_match, level: string, title: string) => '#'.repeat(Number(level)) + ' ' + title.trim() + '\n'
      )
      if (replaced === n.value || /<\/?[a-z][^>]*>/i.test(replaced)) throw new Issue('embedded_markdown_html')
      edits.push({ start: n.position.start.offset!, end: n.position.end.offset!, text: replaced })
    }
    if (n.url && n.position) {
      const { start, end } = n.position
      const raw = body.slice(start.offset, end.offset)
      const value = link(n.url, base)
      if (value !== n.url && !raw.startsWith('<')) {
        const prefix =
          n.type === 'definition'
            ? /^ {0,3}\[(?:\\.|[^\]])+\]:\s*/.exec(raw)?.[0].length
            : raw.lastIndexOf(
                '](',
                (n.children?.at(-1)?.position?.end.offset ?? start.offset!) - start.offset! + 2
              ) + 2
        if (!prefix || prefix < 2) throw new Issue('ambiguous_markdown_link')
        const offset = prefix + (raw.slice(prefix).match(/^\s*<?/)?.[0].length ?? 0)
        const rest = raw.slice(offset)
        if (!rest.startsWith(n.url)) throw new Issue('ambiguous_markdown_link')
        edits.push({ start: start.offset! + offset, end: start.offset! + offset + n.url.length, text: value })
      }
    }
    n.children?.forEach(visit)
  }
  visit(fromMarkdown(body))
  for (const e of edits.sort((a, b) => b.start - a.start))
    body = body.slice(0, e.start) + e.text + body.slice(e.end)
  return body
}

export function decode(page: Page) {
  const header = page.headers['content-type'] ?? ''
  const meta = /<meta\s[^>]{0,400}?charset\s*=\s*["']?([\w-]+)/i.exec(
    page.bytes.subarray(0, 4096).toString('latin1')
  )
  const bom = page.bytes.subarray(0, 2).toString('hex')
  const encoding =
    (bom === 'fffe' ? 'utf-16le' : bom === 'feff' ? 'utf-16be' : undefined) ??
    /charset=["']?([\w-]+)/i.exec(header)?.[1] ??
    meta?.[1] ??
    'utf-8'
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(page.bytes).replace(/\r\n?/g, '\n')
  } catch {
    throw new Issue('unsupported_charset', 'unsupported')
  }
}
export type Extract = { body: string; language: string | null; effective_date: string | null }
export function whitespace(body: string) {
  // Keep indentation and hard line breaks in Markdown, including literal code.
  const keep = new Set<number>()
  type Block = {
    type: string
    children?: Block[]
    position?: { start: { line: number }; end: { line: number } }
  }
  function visit(n: Block) {
    if (n.type === 'code' && n.position)
      for (let i = n.position.start.line; i <= n.position.end.line; i++) keep.add(i)
    n.children?.forEach(visit)
  }
  visit(fromMarkdown(body))
  return (
    body
      .split('\n')
      .map((line, i) =>
        keep.has(i + 1)
          ? line
          : line.replace(/[ \t]+$/, (tail) => (line.trim() && tail.endsWith('  ') ? '  ' : ''))
      )
      .join('\n')
      .trimEnd() + '\n'
  )
}
export function normalizePage(
  page: Page,
  knownLanguage: string | null,
  baseUrl: string,
  titlePattern: RegExp,
  rejectedTitle: RegExp,
  substantive: RegExp
) {
  const mime = (page.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
  if (mime === 'application/pdf' || page.bytes.subarray(0, 5).toString() === '%PDF-')
    throw new Issue('pdf', 'unsupported')
  const path = new URL(page.url).pathname
  const text = decode(page)
    .trim()
    .replace(/^\uFEFF/, '')
  if (text.includes('\0')) throw new Issue('binary', 'unsupported')
  const html =
    ['text/html', 'application/xhtml+xml'].includes(mime) ||
    (/\.(?:x?html?)$/i.test(path) && /^(?:<!doctype|<html|<head|<!--)/i.test(text))
  let body: string,
    heading: string,
    language =
      knownLanguage ??
      (/^[a-z]{2,3}(?:-[a-z0-9]+)*(?:,\s*[a-z]{2,3}(?:-[a-z0-9]+)*)*$/i.test(
        String(page.headers['content-language'])
      )
        ? String(page.headers['content-language'])
        : null)
  if (html) {
    const doc = htmlBody(text, baseUrl, titlePattern, rejectedTitle, substantive)
    body = doc.body
    heading = doc.heading
    language = doc.language ?? language
  } else {
    if (!['text/markdown', 'text/x-markdown', 'text/plain'].includes(mime))
      throw new Issue('unsupported_media', 'unsupported')
    if (!text || /^\s*<(?:html|!doctype)/i.test(text)) throw new Issue('ambiguous_format')
    const isMd = /markdown/.test(mime) || /\.(?:md|markdown)$/i.test(path)
    let source = text
    if (isMd && source.startsWith('---\n')) {
      const end = source.indexOf('\n---\n', 4)
      if (end < 0 || end > 8192) throw new Issue('source_front_matter')
      const fields = parseYaml(source.slice(4, end), { maxAliasCount: 0 })
      if (
        !fields ||
        typeof fields !== 'object' ||
        Object.keys(fields).some(
          (k) => !['title', 'layout', 'permalink', 'lang', 'language', 'description'].includes(k)
        )
      )
        throw new Issue('source_front_matter')
      const title = fields.title
      source = source.slice(end + 5).trimStart()
      if (typeof title === 'string' && titlePattern.test(title) && !titlePattern.test(source.split('\n')[0]))
        source = '# ' + title + '\n\n' + source
      if (typeof fields.lang === 'string') language = fields.lang
      else if (typeof fields.language === 'string') language = fields.language
    }
    if (isMd) source = source.replace(/^<!--[^]*?-->\s*/, '')
    body = isMd ? markdownLinks(source, baseUrl) : source
    const opening = body
      .split('\n')
      .filter((l) => l.trim())
      .slice(0, 2)
    // An explicit heading or plain title takes precedence over references to
    // another policy in the first paragraph of a home page or a contract.
    heading = (
      opening[0]?.match(/^#{1,6}\s/) || titlePattern.test(opening[0] ?? '') ? opening[0] : opening.join(' ')
    ).replace(/^[#*\s]+/, '')
  }
  checkText(body)
  return {
    body: whitespace(body),
    heading,
    language: knownLanguage?.includes(',') ? knownLanguage : language?.trim() || knownLanguage
  }
}
export function extract(page: Page, knownLanguage: string | null = null, baseUrl = page.url): Extract {
  const { body, heading, language } = normalizePage(
    page,
    knownLanguage,
    baseUrl,
    policyTitle,
    badTitle,
    legalText
  )
  if (badTitle.test(heading) || !policyTitle.test(heading) || !legalText.test(body) || body.length < 70)
    throw new Issue('insufficient_policy_evidence')
  if (
    /(?:app store|google play).{0,45}(?:apps|builds|versions).{0,25}(?:are covered at|have (?:a |their )?(?:separate|different) privacy)/i.test(
      body
    )
  )
    throw new Issue('different_product_edition')
  if (
    /(?:^|\n)\s*(?:>\s*)?(?:\*{0,2}(?:draft|template)\b[.:]?\*{0,2}\s*(?:policy|the bracketed|for review|not for publication))|\[(?:insert (?:date|name)|your (?:company|app) name)\]/i.test(
      body
    )
  )
    throw new Issue('draft_or_template')
  checkText(body)
  const month = '(?:January|February|March|April|May|June|July|August|September|October|November|December)'
  const date =
    new RegExp(
      `(?:effective(?:\\s+(?:as\\s+of|date|from))?\\s*[:–-]?\\s*|生效日期[：:\\s]*)(\\d{4}-\\d\\d-\\d\\d|${month}\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\s+${month}\\s+\\d{4}|${month}\\s+\\d{4})\\b`,
      'i'
    ).exec(body.replaceAll('*', ''))?.[1] ?? null
  return {
    body: whitespace(body),
    language: knownLanguage?.includes(',') ? knownLanguage : language?.trim() || knownLanguage,
    effective_date: date
  }
}
