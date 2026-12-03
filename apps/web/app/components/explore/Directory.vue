<script setup lang="ts">
import '~/assets/css/directory.css'
import { getExploreApps } from '~/services/explore-directory'
import type { ExploreFilters, ExploreParams } from '~/types/explore'

import { categories, categoryByName, type ExploreCategory } from '~/data/categories'

const props = defineProps<{ category?: ExploreCategory }>()
const path = props.category?.path ?? '/explore'
const route = useRoute()
const router = useRouter()
const { data, status, refresh } = await useLazyAsyncData(`explore:directory:${path}`, () => getExploreApps(route.query, props.category?.name), { watch: [() => route.query] })
if (import.meta.server && status.value === 'error') setResponseStatus(500)
const related = computed(() => categories.filter(item => data.value?.otherCategoryNames.includes(item.name)).slice(0, 4))
const params = computed(() => data.value?.params ?? {})
const filteredCategory = computed(() => categoryByName(params.value.category))
const searchFilters = computed(() => {
  const fields = { ...params.value }
  delete fields.page
  delete fields.q
  return fields
})
const active = computed(() => (data.value?.groups ?? []).flatMap(group => {
  const option = group.options.find(option => option.value === params.value[group.key])
  return option ? [{ key: group.key, label: option.label }] : []
}))
const filters = computed<ExploreFilters>(() => Object.fromEntries(active.value.map(item => [item.key, params.value[item.key]])))
function change(patch: ExploreParams) {
  return navigateTo({ path, query: { ...params.value, page: undefined, ...patch } })
}
function applyFilters(next: ExploreFilters) {
  return navigateTo({ path, query: { q: params.value.q, sort: params.value.sort, ...Object.fromEntries(Object.entries(next).filter(([, value]) => value)) } }, { replace: route.hash === '#filters' })
}
const grid = ref(false)
const mounted = ref(false)
let sheetHistory = false
onMounted(() => {
  mounted.value = true
  try { grid.value = localStorage.getItem('explore:view') === 'grid' } catch { /* Storage is optional. */ }
})
function view(value: boolean) {
  grid.value = value
  try { localStorage.setItem('explore:view', value ? 'grid' : 'list') } catch { /* Use in-memory preference. */ }
}
function openSheet() {
  sheetHistory = true
  return navigateTo({ path, query: route.query, hash: '#filters' })
}
function closeSheet() {
  if (sheetHistory) { sheetHistory = false; router.back(); return }
  return navigateTo({ path, query: route.query }, { replace: true })
}
</script>

<template>
  <div class="public-design legal-directory"><div class="design-width">
    <SiteBreadcrumb :items="category ? [{ label: 'Explore', to: '/explore' }, { label: category.name }] : [{ label: 'Explore' }]" />
    <header class="directory-intro"><h1>{{ category ? `${category.name} App Policies` : 'Explore app policies.' }}</h1><p>{{ category?.description ?? 'Discover privacy policies and terms of service from real-world apps.' }}</p>
      <p v-if="category && data" class="category-count">{{ data.datasetSize }} {{ data.datasetSize === 1 ? 'app' : 'apps' }} in this category · Fictional example directory</p>
      <ExploreSearch live :path="path" :keyword="params.q" :filters="searchFilters" placeholder="Search apps or developers..." />
    </header>
    <details v-if="category" class="category-browse"><summary>Browse categories</summary><nav aria-label="Categories"><NuxtLink v-for="item in categories" :key="item.id" :to="item.path" :aria-current="item.slug === category.slug ? 'page' : undefined">{{ item.name }}</NuxtLink></nav></details>
    <div class="directory-columns">
      <aside aria-label="Directory filters" class="directory-sidebar"><ExploreFilters v-if="data" :groups="data.groups" :values="filters" :size="data.datasetSize" @change="(key, value) => change({ [key]: value || undefined })" @reset="applyFilters({})" /></aside>
      <section id="results" class="directory-content" aria-labelledby="result-title" :aria-busy="status === 'pending'">
        <header class="directory-toolbar"><div><h2 id="result-title">{{ category ? 'Applications' : params.category || 'All applications' }}</h2><p v-if="data && status === 'success'" aria-live="polite">{{ data.total }} {{ data.total === 1 ? 'app' : 'apps' }} found <span v-if="data.demo && !category" class="collection-note">Fictional examples</span></p><NuxtLink v-if="!category && filteredCategory" :to="filteredCategory.path" class="text-link">Browse the {{ params.category }} category →</NuxtLink></div>
          <div class="directory-tools"><button type="button" class="sheet-trigger" aria-haspopup="dialog" @click="openSheet">Filters ({{ active.length }})</button>
            <label class="directory-sort"><span>Sort</span><select aria-label="Sort by" :value="params.sort || 'name-asc'" @change="change({ sort: ($event.target as HTMLSelectElement).value === 'name-desc' ? 'name-desc' : undefined })"><option value="name-asc" :selected="!params.sort">Name A–Z</option><option value="name-desc" :selected="params.sort === 'name-desc'">Name Z–A</option></select></label>
            <div role="group" aria-label="Directory view" class="view-switch"><button type="button" aria-label="List view" title="List view" :aria-pressed="!grid" @click="view(false)"><i class="list-glyph" /></button><button type="button" aria-label="Grid view" title="Grid view" :aria-pressed="grid" @click="view(true)"><i class="grid-glyph" /></button></div>
          </div>
        </header>
        <div v-if="active.length" class="chosen-filters"><button v-for="item in active" :key="item.key" type="button" :aria-label="`Remove ${item.label} filter`" @click="change({ [item.key]: undefined })">{{ item.label }} <span aria-hidden="true">×</span></button></div>
        <div v-if="status === 'error'" class="directory-state" role="alert"><h3>Unable to load apps.</h3><button class="site-button" @click="refresh()">Retry</button></div>
        <div v-else-if="status === 'pending' || !data" aria-label="Loading apps" class="directory-entries" :class="{ tiled: grid }"><div v-for="i in 6" :key="i" class="directory-skeleton" aria-hidden="true"><i /><span /></div></div>
        <div v-else-if="!data.datasetSize" class="directory-state"><h3>No apps available yet.</h3></div>
        <div v-else-if="!data.total" class="directory-state"><h3>No apps found.</h3><p>Try a different search term or adjust your filters.</p><div><button v-if="params.q" class="site-button" @click="change({ q: undefined })">Clear search</button><button v-if="active.length" class="site-button" @click="applyFilters({})">Reset filters</button></div></div>
        <template v-else><div class="directory-entries" :class="{ tiled: grid }"><ExploreAppCard v-for="app in data.items" :key="app.slug" directory :app="app" /></div>
          <ExplorePager :path="path" :params="params" :page="data.page" :pages="data.totalPages" :page-size="data.pageSize" :total="data.total" />
        </template>
      </section>
    </div>
    <section v-if="category && related.length" class="category-related"><h2>Related categories</h2><nav aria-label="Other app categories"><NuxtLink v-for="item in related" :key="item.id" :to="item.path">{{ item.name }} →</NuxtLink></nav></section>
    <ExploreFilterSheet v-if="mounted && route.hash === '#filters' && data" :groups="data.groups" :size="data.datasetSize" :values="filters" @close="closeSheet" @apply="applyFilters" />
  </div></div>
</template>
