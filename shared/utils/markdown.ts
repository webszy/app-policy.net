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
