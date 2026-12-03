import MarkdownIt from 'markdown-it'

// Only explicit user-activated links. No relative/scheme-relative navigation or remote embeds.
export function safeLink(value: string) {
  if (/[\s\\\p{Cc}]/u.test(value)) return false
  if (value.startsWith('#')) return true
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(value).protocol) }
  catch { return false }
}

const parser = new MarkdownIt({ html: false, linkify: false, typographer: false })
parser.validateLink = safeLink
parser.renderer.rules.image = (tokens, index) => parser.utils.escapeHtml(tokens[index]?.content ?? '')

export function renderMarkdown(source: string) {
  return parser.render(source)
}

export interface DocumentHeading {
  id: string
  text: string
  level: number
}

// Parse once so the TOC and the HTML share the same heading text and IDs.
// Only this public reader adds attributes; the editor keeps its original output.
export function renderDocumentMarkdown(source: string) {
  const env = {}
  const tokens = parser.parse(source, env)
  const headings: DocumentHeading[] = []
  const used = new Set<string>()
  const hasTitle = tokens.some(token => token.type === 'heading_open' && token.tag === 'h1')
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'inline') {
      for (const child of token.children ?? []) {
        if (child.type === 'link_open' && /^https?:\/\//i.test(String(child.attrGet('href') ?? ''))) {
          child.attrSet('target', '_blank')
          child.attrSet('rel', 'noopener noreferrer')
        }
      }
    }
    if (token.type !== 'heading_open' && token.type !== 'heading_close') continue
    const level = Math.min(6, Number(token.tag.slice(1)) + Number(hasTitle))
    token.tag = `h${level}`
    if (token.type !== 'heading_open') continue
    const text = (tokens[index + 1]?.children ?? [])
      .map(child => child.type.endsWith('break') ? ' ' : child.content).join('').trim()
    const slug = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-|-$/g, '')
    const base = `section-${slug || 'heading'}`
    let id = base
    let suffix = 2
    while (used.has(id)) id = `${base}-${suffix++}`
    used.add(id)
    token.attrSet('id', id)
    headings.push({ id, text: text || 'Untitled section', level })
  }
  return { headings, html: parser.renderer.render(tokens, parser.options, env) }
}
