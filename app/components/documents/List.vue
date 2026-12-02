<script setup lang="ts">
import { types, type DocumentInfo } from '~~/shared/schemas/document'

const props = defineProps<{ appId: string }>()
const base = `/api/apps/${props.appId}/documents`
const { data, error, refresh } = await useFetch<DocumentInfo[]>(base, { retry: 0 })
const labels = { 'privacy-policy': 'Privacy Policy', 'terms-of-service': 'Terms of Service', 'custom': 'Custom Document' }
const dialog = useTemplateRef('dialog')
const selected = ref<DocumentInfo>()
const mode = ref<'create' | 'rename' | 'delete'>('create')
const title = ref('')
const type = ref<DocumentInfo['type']>('custom')
const busy = ref(false)
const message = ref('')
function open(action: typeof mode.value, doc?: DocumentInfo) {
  selected.value = doc
  mode.value = action
  title.value = doc?.title ?? ''
  type.value = 'custom'
  message.value = ''
  dialog.value?.showModal()
}
async function submit() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    if (mode.value === 'create') {
      const doc = await $fetch<DocumentInfo>(base, { method: 'POST', body: { title: title.value, type: type.value }, retry: 0 })
      dialog.value?.close()
      await navigateTo(`/dashboard/apps/${props.appId}/documents/${doc.id}`)
      return
    }
    const url = `${base}/${selected.value!.id}`
    if (mode.value === 'delete') await $fetch(url, { method: 'DELETE', retry: 0 })
    else await $fetch(url, { method: 'PATCH', body: { title: title.value }, retry: 0 })
    await refresh()
    dialog.value?.close()
  }
  catch (err) { message.value = appErrorMessage(err) }
  finally { busy.value = false }
}
</script>

<template>
  <section class="panel">
    <AppsLoadState v-if="error || !data" :pending="!error" :error="error" @retry="refresh()" />
    <template v-else>
      <header class="flex flex-wrap items-center justify-between gap-3"><h2 class="section-title">{{ data.length ? 'Documents' : 'No documents yet' }}</h2><button class="action primary-action" @click="open('create')">Create Document</button></header>
      <ul class="divide-y divide-line">
        <li v-for="doc in data" :key="doc.id" class="flex flex-wrap items-center gap-3 py-4">
          <div class="min-w-0 flex-1"><NuxtLink class="break-words font-medium underline" :to="`/dashboard/apps/${appId}/documents/${doc.id}`">{{ doc.title }}</NuxtLink><p class="text-sm text-muted">{{ labels[doc.type] }} · Updated {{ appDate(new Date(doc.updatedAt * 1000).toISOString()) }}</p></div>
          <button class="action" :aria-label="`Rename ${doc.title}`" @click="open('rename', doc)">Rename</button><button class="action" :aria-label="`Delete ${doc.title}`" @click="open('delete', doc)">Delete</button>
        </li>
      </ul>
    </template>
    <dialog ref="dialog" class="app-dialog" aria-labelledby="document-action" @cancel="busy && $event.preventDefault()">
      <form class="grid gap-4" @submit.prevent="submit">
        <h2 id="document-action" class="section-title">{{ { create: 'Create Document', rename: 'Rename Document', delete: 'Delete Document?' }[mode] }}</h2>
        <p v-if="mode === 'delete'">Permanently delete “{{ selected?.title }}” and its draft?</p>
        <template v-else>
          <label>Document title<input v-model="title" required maxlength="160" autofocus class="mt-1 w-full rounded border border-line p-2"></label>
          <label v-if="mode === 'create'">Document type<select v-model="type" class="mt-1 w-full rounded border border-line bg-paper p-2"><option v-for="kind in types" :key="kind" :value="kind" :disabled="kind !== 'custom' && data?.some(doc => doc.type === kind)">{{ labels[kind] }}</option></select></label>
        </template>
        <p v-if="message" role="alert">{{ message }}</p>
        <div class="flex justify-end gap-2"><button type="button" class="action" :disabled="busy" @click="dialog?.close()">Cancel</button><button class="action" :class="mode === 'delete' ? 'danger-action' : 'primary-action'" :disabled="busy || (mode !== 'delete' && !title.trim())">{{ { create: 'Create', rename: 'Save', delete: 'Delete' }[mode] }}</button></div>
      </form>
    </dialog>
  </section>
</template>
