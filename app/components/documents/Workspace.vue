<script setup lang="ts">
import MarkdownEditor from '../editor/MarkdownEditor.vue'
import type { MarkdownEditorExpose } from '../editor/types'
import { draftByteLimit, themes, type DocumentInfo, type Draft } from '~~/shared/schemas/document'

const props = defineProps<{ doc: DocumentInfo, draft: Draft }>()
const appPath = `/dashboard/apps/${props.doc.appId}`
const base = `/api/apps/${props.doc.appId}/documents/${props.doc.id}`
const { content, dirty, status, save } = useDocumentAutosave(props.draft, body => $fetch(`${base}/draft`, { method: 'PUT', body, retry: 0 }))
const editor = useTemplateRef<MarkdownEditorExpose>('editor')
const file = useTemplateRef('file')
const mode = ref<'Edit' | 'Preview'>('Edit')
const theme = ref(props.doc.theme)
const changingTheme = ref(false)
const message = ref('')
const liveText = () => editor.value?.getMarkdown() ?? content.value
const unsaved = () => dirty.value || liveText() !== content.value
function leave() { return !unsaved() || window.confirm('Leave this document? Recent edits may be lost.') }
onBeforeRouteLeave(leave)
onBeforeRouteUpdate((to, from) => to.path === from.path || leave())
function beforeUnload(event: BeforeUnloadEvent) {
  if (unsaved()) { event.preventDefault(); event.returnValue = '' }
}
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
function switchMode(next: typeof mode.value) {
  content.value = liveText()
  mode.value = next
}
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.[0]
  input.value = ''
  if (!selected) return
  message.value = ''
  if (!/\.(md|markdown|txt)$/i.test(selected.name) || selected.size > draftByteLimit) { message.value = 'Choose a .md, .markdown or .txt file up to 512 KiB.'; return }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer())
    if (liveText() && !window.confirm('Replace the current draft with the imported Markdown?')) return
    editor.value?.setMarkdown(text)
    content.value = text
  }
  catch { message.value = 'Use a UTF-8 text file.' }
}
function download() {
  const text = liveText()
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  const title = Array.from(props.doc.title.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')).slice(0, 55).join('').replace(/[. ]+$/g, '')
  anchor.download = `${/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(title) ? '_' : ''}${title || 'document'}.md`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function changeTheme(event: Event) {
  const select = event.target as HTMLSelectElement
  changingTheme.value = true
  message.value = ''
  try {
    const updated = await $fetch<DocumentInfo>(base, { method: 'PATCH', body: { theme: select.value }, retry: 0 })
    theme.value = updated.theme
  }
  catch (err) { select.value = theme.value; message.value = appErrorMessage(err) }
  finally { changingTheme.value = false }
}
</script>

<template>
  <section class="mx-auto max-w-4xl">
    <nav aria-label="Breadcrumb" class="mb-6 flex flex-wrap gap-2 text-sm text-muted"><NuxtLink to="/dashboard" class="underline">My Apps</NuxtLink> / <NuxtLink :to="appPath" class="underline">App documents</NuxtLink></nav>
    <h1 class="page-title break-words">{{ doc.title }}</h1>
    <div class="my-5 flex flex-wrap items-center gap-2 border-b border-line pb-4">
      <button v-for="item in (['Edit', 'Preview'] as const)" :key="item" class="action" :class="{ 'primary-action': mode === item }" :aria-pressed="mode === item" @click="switchMode(item)">{{ item }}</button>
      <span role="status" class="mr-auto px-2 text-sm text-muted">{{ status }}</span>
      <button v-if="status === 'Save Failed'" class="action" @click="save">Retry save</button>
      <label class="text-sm">Theme <select class="rounded border border-line bg-paper p-2 capitalize" :value="theme" :disabled="changingTheme" @change="changeTheme"><option v-for="preset in themes" :key="preset" :value="preset">{{ preset }}</option></select></label>
      <details class="relative"><summary class="action">More actions</summary><div class="absolute right-0 z-20 mt-1 grid w-44 gap-1 rounded border border-line bg-paper p-2"><button class="action" @click="file?.click()">Import Markdown</button><button class="action" @click="download">Export Markdown</button></div></details>
      <input ref="file" type="file" hidden accept=".md,.markdown,.txt" @change="importFile">
    </div>
    <p v-if="status === 'Conflict'" class="mb-3" role="alert">Another tab saved a newer draft. Export your edits before reloading the latest version.</p>
    <p v-if="status === 'Save Failed'" class="mb-3" role="alert">Your edits are still here. Check the 512 KiB limit and retry.</p>
    <p v-if="message" class="mb-3" role="alert">{{ message }}</p>
    <MarkdownEditor v-show="mode === 'Edit'" ref="editor" v-model="content" @error="message = $event.message" />
    <DocumentsPreview v-if="mode === 'Preview'" :content="content" :theme="theme" />
  </section>
</template>
