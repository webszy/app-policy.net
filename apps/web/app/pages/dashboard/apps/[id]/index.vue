<script setup lang="ts">
import type { ManagedApp } from '~~/shared/types/app'

definePageMeta({ middleware: 'dashboard', key: route => route.path })
const route = useRoute()
const url = `/api/apps/${encodeURIComponent(String(route.params.id))}`
const { data: app, error, refresh } = await useFetch<ManagedApp>(url, { lazy: true, retry: 0 })
useHead({ title: () => `${app.value?.name ?? 'App'} · app-policy` })
const tab = ref<'Documents' | 'Settings'>('Documents')
const mode = ref<'rename' | 'delete'>()
const copyStatus = ref('')
async function copyId() {
  if (!app.value) return
  try { await navigator.clipboard.writeText(app.value.publicId); copyStatus.value = 'Copied' }
  catch { copyStatus.value = 'Select the ID to copy it manually.' }
}
async function saved(updated?: ManagedApp) {
  mode.value = undefined
  clearNuxtData('app-list')
  if (updated) app.value = updated
  else await navigateTo('/dashboard')
}
</script>

<template>
  <section>
    <nav aria-label="Breadcrumb" class="mb-6 flex gap-2 text-sm text-muted"><NuxtLink to="/dashboard" class="underline">My Apps</NuxtLink><span v-if="app" class="truncate">/ {{ app.name }}</span></nav>
    <AppsLoadState v-if="error || !app" :pending="!error" :error="error" @retry="refresh()" />
    <template v-else>
      <header><span aria-hidden="true" class="brand-mark mb-4 block" /><h1 class="page-title break-all">{{ app.name }}</h1><p class="mt-3 text-muted">Last updated <time :datetime="app.updatedAt">{{ appDate(app.updatedAt) }}</time></p></header>
      <div class="my-6 flex gap-2 border-b border-line pb-3" aria-label="App sections">
        <button v-for="section in (['Documents', 'Settings'] as const)" :key="section" class="action" :aria-pressed="tab === section" :class="{ 'primary-action': tab === section }" @click="tab = section">{{ section }}</button>
      </div>
      <DocumentsList v-if="tab === 'Documents'" :app-id="app.id" />
      <div v-else class="grid gap-4">
        <div class="panel"><h2 class="section-title">General</h2><p class="my-3 break-all">App Name · {{ app.name }}</p><button class="action" @click="mode = 'rename'">Rename App</button></div>
        <div class="panel"><h2 class="section-title">Public Identity</h2><p class="my-3 text-muted">Your public ID remains unchanged when you rename your app.</p><label for="public-id" class="block text-sm">Public ID</label><div class="mt-2 flex flex-wrap gap-2"><input id="public-id" class="min-w-0 flex-1 rounded border border-line px-2 font-mono text-sm" readonly :value="app.publicId"><button class="action" @click="copyId">Copy</button></div><p role="status" class="text-sm">{{ copyStatus }}</p></div>
        <div class="panel"><h2 class="section-title">Danger Zone</h2><button class="action danger-action mt-4" @click="mode = 'delete'">Delete App</button></div>
      </div>
      <AppsEditor v-if="mode" :mode="mode" :app="app" @close="mode = undefined" @saved="saved" @stale="refresh()" />
    </template>
  </section>
</template>
