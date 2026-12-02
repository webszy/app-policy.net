<script setup lang="ts">
import type { DocumentInfo, Draft } from '~~/shared/schemas/document'

definePageMeta({ middleware: 'dashboard', key: route => route.path })
const route = useRoute()
const base = `/api/apps/${encodeURIComponent(String(route.params.id))}/documents/${encodeURIComponent(String(route.params.doc))}`
const request = useRequestFetch()
const { data, error, refresh } = await useAsyncData(base, async () => {
  const [doc, draft] = await Promise.all([request<DocumentInfo>(base), request<Draft>(`${base}/draft`)])
  return { doc, draft }
})
useHead({ title: () => `${data.value?.doc.title ?? 'Document'} · app-policy` })
</script>

<template>
  <DocumentsWorkspace v-if="data" :doc="data.doc" :draft="data.draft" />
  <AppsLoadState v-else :pending="!error" :error="error" @retry="refresh()" />
</template>
