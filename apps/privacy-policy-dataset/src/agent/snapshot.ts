import { createHash } from 'node:crypto'
import { JSDOM } from 'jsdom'
import MarkdownIt from 'markdown-it'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { canonical, checkText, hash, Issue } from '../model.ts'
import { decode } from '../extract.ts'
import type { Page } from '../network.ts'
import type { Identity, Receipt } from './schema.ts'

export const markdown = new MarkdownIt({ html: true })
const atomicTags = 'h1,h2,h3,h4,h5,h6,p,ol,ul,table,pre,dl,blockquote,address,summary,hr,figure'
const containers = 'body,main,article,section,header,footer,nav,aside,div,details,form,dialog,fieldset'
const collapse = (s: string) => s.replace(/\s+/gu, ' ').trim()
function safeContext(value: string) {
  try {
    return checkText(value)
  } catch (e) {
    if (!(e instanceof Issue) || e.code !== 'credential_like_content') throw e
    return ''
  }
}
export type Block = {
  id: string
  path: string
  tag: string
  heading_level: number | null
  text: string
  structure: string
  flags: string[]
  start?: number
  end?: number
}
export type SnapshotLink = {
  id: string
  url: string
  original_url: string
  label: string
  context: string
  path: string
}
export type PageSnapshot = {
  receipt: Receipt
  blocks: Block[]
  links: SnapshotLink[]
  dom: string[]
  signals: string[]
  base: string
  raw: string
  page: Page
}

function guardPage(doc: Document) {
  for (const el of doc.querySelectorAll('meta[name]'))
    if (
      /^(?:robots|privacypolicydataset)$/i.test(el.getAttribute('name')!) &&
      /\b(?:noarchive|noindex|none)\b/i.test(el.getAttribute('content') ?? '')
    )
      throw new Issue('archiving_restricted')
  if (
    doc.querySelector(
      'input[type=password],iframe[src*="captcha"],[class*="g-recaptcha"],form[id*="challenge"]'
    ) ||
    /captcha|verify (?:that )?you are human|just a moment|access denied|^\s*(?:sign in|log in|登录)\s*$|人机验证/i.test(
      [doc.title, doc.querySelector('h1')?.textContent].join('\n').trim()
    )
  )
    throw new Issue('access_restricted')
}

function describeLinks(doc: Document, base: string, paths: Map<Node, string>) {
  const links: SnapshotLink[] = []
  for (const el of doc.querySelectorAll('body a[href]')) {
    let target: string, original: string
    try {
      original = checkText(new URL(el.getAttribute('href')!, base).href)
      target = canonical(original)
    } catch {
      continue
    } // Mail, fragments with credentials, and unsafe targets cannot become fetch tasks.
    links.push({
      id: `l${links.length + 1}`,
      url: target,
      original_url: original,
      label: safeContext(collapse(el.textContent || el.getAttribute('aria-label') || '')),
      context: safeContext(collapse(el.parentElement?.textContent ?? '')).slice(0, 420),
      path: paths.get(el) ?? `a[${links.length + 1}]`
    })
  }
  return links
}

function htmlParts(raw: string, baseUrl: string) {
  // JSDOM's default parses markup only. Resource loading and script execution are disabled.
  const window = new JSDOM(raw).window
  try {
    const doc = window.document
    guardPage(doc)
    const baseTag = doc.querySelector('base[href]')?.getAttribute('href')
    const base = baseTag ? canonical(new URL(baseTag, baseUrl).href) : baseUrl
    const signals: string[] = []
    for (const [selector, label] of [
      ['script', 'scripts_present'],
      ['details:not([open])', 'collapsed_details'],
      ['[hidden],[aria-hidden=true],[style*="display: none"],[style*="display:none"]', 'hidden_elements'],
      ['iframe,template,noscript,[data-src],[aria-busy=true]', 'inspect_unloaded_content'],
      ['img,picture', 'inspect_image_content'],
      ['style,link[rel=stylesheet]', 'stylesheet_present'],
      ['[data-i18n],[data-language-option],[hreflang]', 'language_variants_present']
    ])
      if (doc.querySelector(selector)) signals.push(label)
    const elements = Array.from(doc.body.querySelectorAll('*'))
    if (elements.length > 30000) throw new Issue('snapshot_too_complex')
    const paths = new Map<Node, string>([[doc.body, '/body']])
    const counts = new Map<Node, Map<string, number>>()
    for (const el of elements) {
      const parent = el.parentNode!,
        tag = el.localName
      const siblings = counts.get(parent) ?? new Map<string, number>()
      counts.set(parent, siblings)
      const index = (siblings.get(tag) ?? 0) + 1
      siblings.set(tag, index)
      const path = `${paths.get(parent)}/${tag}[${index}]`
      if (path.length > 3000) throw new Issue('snapshot_too_deep')
      paths.set(el, path)
      if (/(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(el.getAttribute('style') ?? ''))
        el.setAttribute('hidden', '')
    }
    doc
      .querySelectorAll('script,style,noscript,template,iframe,svg,input,object,embed')
      .forEach((el) => el.remove())
    for (const el of [doc.body, ...doc.body.querySelectorAll('*')]) {
      for (const attr of el.getAttributeNames()) {
        if (
          ![
            'id',
            'class',
            'lang',
            'role',
            'aria-label',
            'aria-hidden',
            'aria-expanded',
            'aria-controls',
            'hidden',
            'open',
            'href',
            'alt',
            'title',
            'start',
            'type',
            'value',
            'reversed',
            'colspan',
            'rowspan',
            'dir',
            'hreflang',
            'data-i18n',
            'data-language-option',
            'data-lang',
            'data-locale'
          ].includes(attr)
        )
          el.removeAttribute(attr)
      }
    }
    const links = describeLinks(doc, base, paths)
    const blocks: Block[] = [],
      dom: string[] = []
    function add(el: Element, path: string, html: string, text: string) {
      const tag = el.localName
      if (!text.trim() && !/<(?:img|hr)\b/i.test(html)) return
      const flags = []
      if (el.closest('[hidden],[aria-hidden=true]')) flags.push('hidden')
      if (el.closest('details:not([open])')) flags.push('collapsed')
      if (
        el.closest('nav,header,footer,aside,button,dialog,[role=navigation],[role=banner],[role=contentinfo]')
      )
        flags.push('inspect_surroundings')
      const block = {
        id: `b${blocks.length + 1}`,
        path,
        tag,
        heading_level: /^h[1-6]$/.test(tag) ? Number(tag[1]) : null,
        text: checkText(collapse(text)),
        structure: checkText(html),
        flags
      }
      blocks.push(block)
      dom.push(`${path} ${block.id}`)
    }
    function walk(el: Element) {
      const path = paths.get(el)!
      if (
        el.matches(atomicTags) ||
        (!el.matches(containers) && !el.querySelector(`${atomicTags},${containers}`))
      ) {
        add(el, path, el.outerHTML, el.textContent)
        return
      }
      const shell = (el.cloneNode(false) as Element).outerHTML
      dom.push(checkText(`${path} ${shell.slice(0, shell.indexOf('>') + 1)}`))
      let inline: Node[] = [],
        run = 0
      function flush() {
        if (!inline.length) return
        const wrapper = doc.createElement('div')
        for (const node of inline) wrapper.append(node.cloneNode(true))
        add(el, `${path}/inline[${++run}]`, wrapper.outerHTML, wrapper.textContent)
        inline = []
      }
      for (const node of el.childNodes) {
        if (
          node instanceof window.Element &&
          (node.matches(`${atomicTags},${containers}`) || node.querySelector(`${atomicTags},${containers}`))
        ) {
          flush()
          walk(node)
        } else if (node.nodeType === 3 || node instanceof window.Element) inline.push(node)
      }
      flush()
    }
    walk(doc.body)
    return { base, blocks, links, signals, dom }
  } finally {
    window.close()
  }
}

export function makeSnapshot(
  page: Page,
  identity: Identity,
  source: string,
  mode: Receipt['mode'],
  baseUrl = page.url,
  discoveryOnly = false
): PageSnapshot {
  const mime = (page.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
  if (mime === 'application/pdf' || page.bytes.subarray(0, 5).toString() === '%PDF-')
    throw new Issue('pdf', 'unsupported')
  const raw = decode(page)
  if (raw.includes('\0')) throw new Issue('binary', 'unsupported')
  const isHtml =
    ['text/html', 'application/xhtml+xml'].includes(mime) ||
    (/\.x?html?$/i.test(new URL(page.url).pathname) && /^\s*(?:<!doctype|<html|<head|<!--)/i.test(raw))
  const format = isHtml
    ? 'html'
    : /markdown/.test(mime) || /\.(?:md|markdown)$/i.test(new URL(page.url).pathname)
      ? 'markdown'
      : 'text'
  if (
    !isHtml &&
    (!['text/plain', 'text/markdown', 'text/x-markdown'].includes(mime) ||
      /^\s*<(?:html|!doctype)/i.test(raw))
  )
    throw new Issue('unsupported_media', 'unsupported')
  const snapshot_hash = createHash('sha256').update(page.bytes).digest('hex')
  const snapshot_id = hash(
    JSON.stringify([
      1,
      identity.app_id,
      identity.storefront,
      source,
      page.url,
      baseUrl,
      mode,
      page.headers['content-type'],
      page.headers['content-language'],
      snapshot_hash
    ])
  )
  let parts: ReturnType<typeof htmlParts>
  if (isHtml) parts = htmlParts(raw, baseUrl)
  else {
    const parsed = fromMarkdown(raw)
    const blocks: Block[] = parsed.children.map((node, i) => {
      const start = node.position!.start.offset!,
        end = node.position!.end.offset!
      const structure = (discoveryOnly ? safeContext : checkText)(raw.slice(start, end))
      return {
        id: `b${i + 1}`,
        tag: node.type,
        path: `/document/${node.type}[${i + 1}]`,
        structure,
        text: structure,
        start,
        end,
        heading_level: node.type === 'heading' ? node.depth : null,
        flags: structure ? [] : ['sensitive_block_withheld']
      }
    })
    const window = new JSDOM(markdown.render(raw)).window
    try {
      guardPage(window.document)
      parts = {
        base: baseUrl,
        blocks,
        dom: blocks.map((b) => `${b.path} ${b.id}`),
        signals: parsed.children.some((n) => n.type === 'html') ? ['embedded_html'] : [],
        links: describeLinks(window.document, baseUrl, new Map())
      }
    } finally {
      window.close()
    }
  }
  return {
    ...parts,
    raw,
    page,
    receipt: {
      app_id: identity.app_id,
      storefront: identity.storefront,
      snapshot_id,
      snapshot_hash,
      source_url: source,
      resolved_url: page.url,
      mode,
      format,
      block_count: parts.blocks.length
    }
  }
}
