import assert from 'node:assert/strict'
import test from 'node:test'
import { renderDocumentMarkdown } from '../shared/utils/markdown.ts'

test('reader anchors are stable for inline formatting, Unicode, duplicate and colliding headings', () => {
  const source = '# *A* guide\n\n## [資料](https://example.org/)\n\n## 資料\n\n## 資料-2\n\n### !!!\n\n`## Text`'
  const { headings, html } = renderDocumentMarkdown(source)
  assert.deepEqual(headings.map(({ id }) => id), ['section-a-guide', 'section-資料', 'section-資料-2', 'section-資料-2-2', 'section-heading'])
  assert.deepEqual(headings.map(({ level }) => level), [2, 3, 3, 3, 4])
  assert.equal(headings[0].text, 'A guide')
  assert.doesNotMatch(html, /<h1\b/)
  for (const { id } of headings) assert.ok(html.includes(`id="${id}"`))
  assert.deepEqual(renderDocumentMarkdown(source), { headings, html })
})

test('reader emits safe links and text while preserving Markdown structure', () => {
  const source = [
    '## Overview', '> A quote', '- One\n- Two', '| A | B |\n| --- | --- |\n| 1 | 2 |',
    '[section](#section-overview) · [source](https://example.org/) · [unsafe](javascript:alert)',
    '<script>bad()</script> ![alt](https://example.org/pixel)',
  ].join('\n\n')
  const { html } = renderDocumentMarkdown(source)
  for (const tag of ['blockquote', 'ul', 'table', 'p']) assert.ok(html.includes(`<${tag}>`))
  assert.match(html, /href="#section-overview">section/)
  assert.match(html, /href="https:\/\/example.org\/" target="_blank" rel="noopener noreferrer"/)
  assert.doesNotMatch(html, /<script|<img|href="javascript:/i)
  assert.match(html, /&lt;script&gt;/)
})

test('skipped ranks, multiple titles and repeated stems keep distinct matching HTML and TOC entries', () => {
  const source = '# 开始\n\n##### **资料**\n\n###### 例子\n\n## 资料\n\n# 开始\n\n' + '## 资料\n\n'.repeat(1000)
  const { html, headings } = renderDocumentMarkdown(source)
  const rendered = [...html.matchAll(/<h([2-6]) id="([^"]+)" tabindex="-1">[\s\S]*?<\/h\1>/g)]
  assert.deepEqual(rendered.map(match => match[2]), headings.map(heading => heading.id))
  assert.deepEqual(headings.slice(0, 5).map(heading => heading.level), [2, 3, 4, 3, 2])
  assert.equal(new Set(headings.map(heading => heading.id)).size, 1005)
  assert.deepEqual(renderDocumentMarkdown('#### 第一节\n\n###### Detail').headings.map(h => h.level), [2, 3])
  assert.equal(headings.at(-1).id, 'section-资料-1002')
})

test('heading-free input preserves literal HTML, inert images, code and nested lists', () => {
  const { html, headings } = renderDocumentMarkdown('Plain **bold** and *italic*.\n\n1. first\n   - nested\n\n---\n\n`inline`\n\n```html\n<iframe>\n```\n\n![alt](https://example.org/image)\n\n<iframe src="about:blank"></iframe>\n\n[invalid](data:text/plain,example)')
  assert.deepEqual(headings, [])
  for (const tag of ['strong', 'em', 'ul', 'ol', 'hr', 'pre', 'code']) assert.ok(html.includes(`<${tag}`))
  assert.doesNotMatch(html, /<iframe|<img|href="data:/i)
  assert.match(html, /&lt;iframe/)
})
