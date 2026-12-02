<script setup lang="ts">
import type { AppList, ManagedApp } from '~~/shared/types/app'

definePageMeta({ middleware: 'dashboard' })
useHead({ title: 'My Apps · app-policy' })
const { data, status, error, refresh } = await useFetch<AppList>('/api/apps', { key: 'app-list', retry: 0, lazy: true })
const editor = ref<{ mode: 'create' | 'rename' | 'delete', app?: ManagedApp }>()
async function saved(app?: ManagedApp) {
  const created = editor.value?.mode === 'create'
  editor.value = undefined
  await refresh()
  if (created && app) await navigateTo(`/dashboard/apps/${app.id}`)
}
</script>

<template>
  <section>
    <header class="flex flex-wrap items-end justify-between gap-5">
      <div><h1 class="page-title">My Apps</h1><p class="mt-3 text-muted">Manage your apps and hosted policies.</p></div>
      <button v-if="data?.apps.length" class="action primary-action" :disabled="!data.quota.canCreate" @click="editor = { mode: 'create' }">Create App</button>
    </header>
    <div class="mt-8">
      <AppsLoadState v-if="error || !data" :pending="!error && status !== 'error'" :error="error" @retry="refresh()" />
      <template v-else>
        <div class="mb-7 max-w-md">
          <label for="app-usage" class="flex items-baseline justify-between gap-4"><strong>App Usage</strong><span class="text-sm text-muted">{{ data.quota.used }} of {{ data.quota.limit }} apps used</span></label>
          <progress id="app-usage" :value="data.quota.used" :max="data.quota.limit" class="mt-2 h-2 w-full accent-accent" />
          <p v-if="!data.quota.canCreate" class="mt-1 text-sm text-muted">Your app limit has been reached.</p>
        </div>
        <article v-if="!data.apps.length" class="panel text-center sm:py-14">
          <h2 class="font-serif text-3xl">Create your first app</h2>
          <p class="my-4 text-muted">Add an app to start managing and hosting its policies.</p>
          <button class="action primary-action" :disabled="!data.quota.canCreate" @click="editor = { mode: 'create' }">Create App</button>
        </article>
        <ul v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="app in data.apps" :key="app.id" class="panel relative flex flex-col items-start">
            <span aria-hidden="true" class="brand-mark" />
            <h2 class="mt-5 break-all text-xl font-semibold">{{ app.name }}</h2>
            <p class="mt-1 text-sm text-muted">Last updated <time :datetime="app.updatedAt">{{ appDate(app.updatedAt) }}</time></p>
            <NuxtLink :to="`/dashboard/apps/${app.id}`" class="mt-5 text-accent underline after:absolute after:inset-0" :aria-label="`Open App: ${app.name}`">Open App</NuxtLink>
            <details class="absolute right-4 top-4 text-sm">
              <summary class="cursor-pointer text-muted">More Actions</summary>
              <div class="grid gap-1 rounded-md border border-line bg-paper p-2">
                <button class="action" @click="editor = { mode: 'rename', app }">Rename</button>
                <button class="action" @click="editor = { mode: 'delete', app }">Delete</button>
              </div>
            </details>
          </li>
        </ul>
      </template>
    </div>
    <AppsEditor v-if="editor" v-bind="editor" @close="editor = undefined" @saved="saved" @stale="refresh()" />
  </section>
</template>
