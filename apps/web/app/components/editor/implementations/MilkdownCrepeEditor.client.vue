<script setup lang="ts">
import { CrepeBuilder } from '@milkdown/crepe/builder'
import { blockEdit } from '@milkdown/crepe/feature/block-edit'
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip'
import { listItem } from '@milkdown/crepe/feature/list-item'
import { placeholder } from '@milkdown/crepe/feature/placeholder'
import { table } from '@milkdown/crepe/feature/table'
import { toolbar } from '@milkdown/crepe/feature/toolbar'
import { editorViewCtx, parserCtx, serializerCtx } from '@milkdown/kit/core'
import { uploadConfig } from '@milkdown/kit/plugin/upload'
import { Fragment, Slice, type Node as EditorNode } from '@milkdown/kit/prose/model'
import { Plugin } from '@milkdown/kit/prose/state'
import { $prose, replaceAll } from '@milkdown/kit/utils'
import { renderMarkdown, safeLink } from '~~/shared/utils/markdown'
import type { MarkdownEditorEvents, MarkdownEditorExpose, MarkdownEditorProps } from '../types'
import '../styles/milkdown.css'

const props = defineProps<MarkdownEditorProps>()
const emit = defineEmits<MarkdownEditorEvents>()
const root = useTemplateRef('root')
const textarea = useTemplateRef('textarea')
const plain = ref(false)
const source = ref(props.modelValue)
let editor: CrepeBuilder | undefined
let initialized = false
let disposed = false
let baseline: EditorNode | undefined
function allowed(doc: EditorNode) {
  let valid = true
  doc.descendants(node => {
    if (['image', 'html'].includes(node.type.name) || node.marks.some(mark => mark.type.name === 'link' && mark.attrs.href && !safeLink(mark.attrs.href))) valid = false
    return valid
  })
  return valid
}

function setMarkdown(value: string) {
  source.value = value
  if (!initialized || !editor) return
  try {
    editor.editor.action(ctx => {
      const parsed = ctx.get(parserCtx)(value)
      // Definitions can disappear without changing the rendered HTML (e.g. unused references).
      plain.value = !parsed || !allowed(parsed) || /^ {0,3}\[[^\n]+\]:/m.test(value) || renderMarkdown(value) !== renderMarkdown(ctx.get(serializerCtx)(parsed))
      if (!plain.value) {
        replaceAll(value)(ctx)
        baseline = ctx.get(editorViewCtx).state.doc
      }
    })
  }
  catch { plain.value = true }
}
function getMarkdown() {
  if (!editor || !initialized || plain.value) return source.value
  return editor.editor.action(ctx => {
    const doc = ctx.get(editorViewCtx).state.doc
    return doc.eq(baseline!) ? source.value : ctx.get(serializerCtx)(doc)
  })
}
// Milkdown debounces markdownUpdated. Flush the current view after a document transaction
// as well, so an immediate export, navigation or save indicator observes the same text.
function syncView() {
  if (!initialized || disposed || plain.value || !editor) return
  const doc = editor.editor.action(ctx => ctx.get(editorViewCtx).state.doc)
  if (doc.eq(baseline!)) return
  const value = getMarkdown()
  baseline = doc
  if (value !== source.value) edit(value)
}
function edit(value: string) {
  source.value = value
  emit('update:modelValue', value)
}
watch(() => props.modelValue, value => { if (value !== source.value) setMarkdown(value) })
watch(() => props.readonly, value => { if (initialized) editor?.setReadonly(Boolean(value)) })
function focus() {
  if (plain.value) textarea.value?.focus()
  else if (initialized) editor?.editor.action(ctx => ctx.get(editorViewCtx).focus())
}
defineExpose<MarkdownEditorExpose>({ focus, getMarkdown, setMarkdown })

// Accept clipboard text only, before any vendor HTML parser or uploader can consume the event.
function paste(event: ClipboardEvent) {
  // Native URL fields in Crepe's link controls accept ordinary text paste.
  if ((event.target as Element)?.closest('input, textarea')) return
  event.preventDefault()
  event.stopPropagation()
  if (props.readonly || !initialized || event.clipboardData?.files.length) return
  const text = event.clipboardData?.getData('text/plain')
  if (text) editor?.editor.action(ctx => {
    const view = ctx.get(editorViewCtx)
    const schema = view.state.schema
    const lines = text.split(/\r\n?|\n/).map(line => schema.nodes.paragraph!.create(null, line ? schema.text(line) : undefined))
    view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.from(lines), 1, 1)).scrollIntoView())
  })
}
function drop(event: DragEvent) {
  if (initialized && !event.dataTransfer?.files.length && editor?.editor.action(ctx => ctx.get(editorViewCtx).dragging)) return
  event.preventDefault()
  event.stopPropagation()
}
function click(event: MouseEvent) {
  if ((event.target as Element)?.closest('a')) event.preventDefault()
}
onMounted(async () => {
  const instance = new CrepeBuilder({ root: root.value!, defaultValue: '' })
    .addFeature(blockEdit).addFeature(toolbar).addFeature(table).addFeature(listItem).addFeature(linkTooltip)
    .addFeature(placeholder, { text: props.placeholder ?? 'Write here, or type / for commands', mode: 'doc' })
  editor = instance
  instance.editor.config(ctx => ctx.update(uploadConfig.key, previous => ({ ...previous, uploader: async () => [] })))
    .use($prose(() => new Plugin({
      filterTransaction: transaction => !transaction.docChanged || allowed(transaction.doc),
      view: () => ({ update(view, previous) { if (view.state.doc !== previous.doc) queueMicrotask(syncView) } }),
    })))
  instance.on(listener => listener.focus(() => emit('focus')).blur(() => emit('blur')).markdownUpdated(syncView))
  try {
    await instance.create()
    if (disposed) { await instance.destroy(); return }
    initialized = true
    instance.setReadonly(Boolean(props.readonly))
    setMarkdown(source.value)
    emit('ready')
  }
  catch {
    if (!disposed) { plain.value = true; emit('error', new Error('The visual editor could not start. Your Markdown is available below.')) }
  }
})
onBeforeUnmount(() => {
  disposed = true
  if (initialized) void editor?.destroy()
  initialized = false
})
</script>

<template>
  <div>
    <div v-show="!plain" ref="root" class="document-editor" @paste.capture="paste" @drop.capture="drop" @click.capture="click" />
    <template v-if="plain">
      <p class="mb-3 text-sm text-muted" role="status">This document is open as Markdown to preserve its original text. You can edit or export it here.</p>
      <textarea ref="textarea" aria-label="Markdown source" class="min-h-96 w-full rounded border border-line p-4 font-mono" :value="source" :readonly="readonly" @input="edit(($event.target as HTMLTextAreaElement).value)" @focus="emit('focus')" @blur="emit('blur')" />
    </template>
  </div>
</template>
