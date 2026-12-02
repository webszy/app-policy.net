import { fromMarkdown } from 'mdast-util-from-markdown'
import { normalizePage } from '../extract.ts'
import { Issue } from '../model.ts'
import type { Page } from '../network.ts'
import { primaryTypes, type DocType } from '../validators/legal.ts'

const patterns: [DocType, RegExp][] = [
  [
    'privacy_policy',
    /privacy (?:policy|notice|statement|practices)|data protection (?:policy|notice)|隐私(?:政策|协议|声明)|隱私(?:權政策|政策|聲明)|个人信息保护政策|datenschutzerklärung|politique de confidentialité|política de privacidad/i
  ],
  ['custom_eula', /end[ -]user licen[cs]e agreement|\bEULA\b|最终用户许可协议|軟體授權協議|软件许可协议/i],
  ['user_agreement', /user agreement|用户协议|用戶協議/i],
  ['terms_of_service', /terms (?:of service|and conditions)|服务(?:协议|条款)|服務(?:協議|條款)/i],
  ['terms_of_use', /terms of use|使用(?:协议|条款|協議|條款)/i],
  ['cookie_policy', /cookie policy|cookie 政策/i],
  ['refund_policy', /refund policy|退款政策/i],
  ['subscription_terms', /subscription terms|订阅条款/i],
  ['data_processing_agreement', /data processing agreement|数据处理协议/i],
  ['community_guidelines', /community guidelines|社区准则/i],
  ['acceptable_use_policy', /acceptable use policy|可接受使用政策/i]
]
export const typesIn = (title: string) => patterns.filter(([, rx]) => rx.test(title)).map(([t]) => t)
const titlePattern = new RegExp(
  patterns
    .slice(0, 5)
    .map(([, r]) => r.source)
    .concat('legal (?:documents?|notices?|agreements?)|法律(?:文件|声明|协议)')
    .join('|'),
  'i'
)
const badTitle =
  /^(?:404|403|page not found|not found|home(?:page)?|log[ -]?in|sign in|captcha|access denied|just a moment|登录|人机验证|首页|页面不存在)(?:\b|\s|$)|verify (?:you are|that you are) human/i
const privacyEvidence =
  /(?:data|information|personal|privacy).{0,60}(?:collect|shar|stor|privacy|process|data|information|device)|(?:collect|share|store|process|transmit).{0,60}(?:data|information)|(?:信息|数据|资料|個人資料|个人信息).{0,55}(?:收集|存储|处理|保护|使用)|(?:收集|处理|使用).{0,40}(?:信息|数据|資料)|personenbezogene|données personnelles|datos personales/is
const termsEvidence =
  /\b(?:you (?:agree|may|must|shall|are responsible)|liability|warrant(?:y|ies)|licen[cs]e|governed by|jurisdiction|termination|subscription|prohibited|agree to)\b|(?:用户|您|双方|本软件|本协议|服务).{0,35}(?:应当|责任|同意|许可|不得|终止|遵守|使用|权利|承担)/is
const substantive = new RegExp(`${privacyEvidence.source}|${termsEvidence.source}`, 'is')
const datePattern =
  '(\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{4}年\\s*\\d{1,2}月\\s*\\d{1,2}日|(?:January|February|March|April|May|June|July|August|September|October|November|December)\\s+(?:\\d{1,2},?\\s+)?\\d{4}|\\d{1,2}\\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\\s+\\d{4})'
function date(body: string, label: string) {
  return new RegExp(`(?:${label})[\\s:：–-]*${datePattern}`, 'i').exec(body.replaceAll('*', ''))?.[1] ?? null
}
const active = (title: string) => typesIn(title).filter((t) => primaryTypes.some((p) => p === t))
export type LegalText = {
  body: string
  title: string | null
  document_type: DocType
  included_types: DocType[]
  language: string | null
  effective_date: string | null
  last_updated_date: string | null
  slot: string
}
function materialize(
  body: string,
  title: string | null,
  types: DocType[],
  language: string | null,
  slot = 'whole'
): LegalText {
  const clauses = body
    .split('\n')
    .filter((line) => !/^#{1,6}\s/.test(line) && line.trim() !== title)
    .join('\n')
  if (
    !types.length ||
    body.trim().length < 65 ||
    !substantive.test(clauses) ||
    (title && badTitle.test(title))
  )
    throw new Issue('insufficient_legal_evidence')
  if (
    (types.includes('privacy_policy') && !privacyEvidence.test(clauses)) ||
    (types.some((t) => t !== 'privacy_policy') && !termsEvidence.test(clauses))
  )
    throw new Issue('insufficient_legal_evidence')
  if (
    /\[(?:insert (?:date|name)|your (?:app|company) name)\]|^\s*(?:#{1,6}\s*)?(?:draft for review|template for|示例模板)/im.test(
      body
    )
  )
    throw new Issue('draft_or_template')
  return {
    body,
    title,
    included_types: types,
    document_type: types.length === 1 ? types[0] : 'combined_legal_document',
    language,
    slot,
    effective_date: date(body, 'effective(?: date| as of| from)?|生效日期|生效时间'),
    last_updated_date: date(
      body,
      'last (?:updated|modified)(?: on)?|最后更新(?:日期|时间)?|更新日期|最近更新'
    )
  }
}
export function extractLegal(page: Page, language: string | null = null, base = page.url): LegalText[] {
  const doc = normalizePage(page, language, base, titlePattern, badTitle, substantive)
  const headings = fromMarkdown(doc.body).children.flatMap((n) => {
    if (n.type !== 'heading') return []
    const line = doc.body
      .slice(n.position!.start.offset!, n.position!.end.offset!)
      .split('\n')[0]
      .replace(/^\s*#{1,6}\s+|\s+#+$/g, '')
      .trim()
    return [{ title: line, depth: n.depth, start: n.position!.start.offset!, types: active(line) }]
  })
  const firstLine = doc.body
    .trimStart()
    .split('\n')[0]
    .replace(/^[#* ]+|[ *]+$/g, '')
  const title =
    headings[0]?.start === 0
      ? headings[0].title
      : firstLine.length <= 140 && !/[。.!?]\s/.test(firstLine) && titlePattern.test(firstLine)
        ? firstLine
        : null
  const root = active(title ?? '')
  // A publisher may issue a policy without a heading. Require both an explicit filename and a first-party statement.
  if (
    !title &&
    /\/(?:privacy(?:[-_]policy)?|隐私政策)\.(?:md|markdown|txt)$/i.test(
      decodeURI(new URL(page.url).pathname)
    ) &&
    /^(?:we\b|.{1,60}?\bdoes not (?:collect|process|store)|本(?:应用|软件)|我们)/i.test(firstLine) &&
    privacyEvidence.test(firstLine)
  )
    root.push('privacy_policy')
  // Only top-level sibling document headings with no unassigned preamble have safe boundaries.
  const top = headings.filter((h) => h.depth === 1)
  if (
    top.length > 1 &&
    top[0].start === 0 &&
    top.every((h) => h.types.length === 1) &&
    new Set(top.map((h) => h.types[0])).size === top.length
  ) {
    return top.map((h, i) =>
      materialize(
        doc.body.slice(h.start, top[i + 1]?.start).trimEnd() + '\n',
        h.title,
        h.types,
        doc.language,
        h.types[0]
      )
    )
  }
  const components = headings
    .filter(
      (h) =>
        h.depth <= 2 &&
        !/^(?:(?:links? to|see also|other|third.party|changes to|updates to)\b|其他|第三方|更新)/i.test(
          h.title
        )
    )
    .flatMap((h) => {
      const next = headings.find((n) => n.start > h.start && n.depth <= h.depth)
      const section = doc.body.slice(h.start, next?.start).split('\n').slice(1).join('\n')
      return h.types.filter((t) => (t === 'privacy_policy' ? privacyEvidence : termsEvidence).test(section))
    })
  if (
    !root.length &&
    !/^(?:legal (?:documents?|agreements?|notices?)|法律(?:文件|声明|协议))/i.test(title ?? '')
  )
    throw new Issue('non_legal_page')
  return [materialize(doc.body, title, [...new Set([...root, ...components])], doc.language)]
}
