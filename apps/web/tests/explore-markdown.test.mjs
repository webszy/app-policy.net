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
