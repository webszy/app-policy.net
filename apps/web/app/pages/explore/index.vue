<script setup lang="ts">
import { listExploreApps } from '~/services/explore'
import { documentNames } from '~/types/explore'

definePageMeta({ layout: 'public' })
usePublicSeo('Explore App Privacy Policies | app-policy', 'Browse app policy cases by category, platform, store region, and available legal documents.', { noindex: true })
const { data, error } = await useAsyncData('explore:directory', listExploreApps)
if (error.value) throw error.value
const apps = computed(() => data.value ?? [])
const route = useRoute()
function value(key: string) {
  const entry = route.query[key]
  return typeof entry === 'string' ? entry.trim() : ''
}
const keyword = computed(() => value('q'))
const facets = computed(() => {
  const unique = (values: string[]) => [...new Set(values)].sort().map(v => ({ value: v, label: v }))
  return [
    { key: 'category', label: 'Category', options: unique(apps.value.flatMap(app => app.category ? [app.category] : [])) },
    { key: 'platform', label: 'Platform', options: unique(apps.value.flatMap(app => app.platforms)) },
    { key: 'region', label: 'Store region', options: unique(apps.value.flatMap(app => app.storeRegions)) },
    { key: 'document', label: 'Document type', options: Object.entries(documentNames).map(([value, label]) => ({ value, label })) },
  ]
})
const selected = computed(() => Object.fromEntries(facets.value.map(facet => [facet.key, value(facet.key)]).filter(([, v]) => v)))
const filtered = computed(() => {
  const { category, platform, region, document } = selected.value
  const query = keyword.value.toLowerCase()
  return apps.value.filter(app =>
    `${app.name} ${app.developer}`.toLowerCase().includes(query)
    && (!category || app.category === category)
    && (!platform || app.platforms.includes(platform))
    && (!region || app.storeRegions.includes(region))
    && (!document || app.documentTypes.some(kind => kind === document)))
})
const perPage = 6
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / perPage)))
const page = computed(() => Math.min(pages.value, Math.max(1, Math.floor(Number(value('page'))) || 1)))
const visible = computed(() => filtered.value.slice((page.value - 1) * perPage, page.value * perPage))
function destination(query: Record<string, string | undefined>) {
  return { path: '/explore', query: { ...selected.value, q: keyword.value || undefined, ...query } }
}
function changeFacet(key: string, event: Event) {
  const option = (event.target as HTMLSelectElement).value
  return navigateTo(destination({ [key]: option || undefined }))
}
</script>

<template>
  <div class="site-width directory-page">
    <SiteBreadcrumb :items="[{ label: 'Explore' }]" />
    <header class="page-heading">
      <h1>Explore app policies</h1>
      <p>Discover privacy policies and terms of service from real-world apps.<template v-if="apps.some(app => app.isExample)"> This preview includes fictional examples.</template></p>
    </header>
    <section aria-label="Search and filter apps" class="directory-controls">
      <ExploreSearch :keyword="keyword" :filters="selected" />
      <div class="filter-row">
        <div v-for="facet in facets" :key="facet.key">
          <label :for="`filter-${facet.key}`">{{ facet.label }}</label>
          <select :id="`filter-${facet.key}`" :value="value(facet.key)" @change="changeFacet(facet.key, $event)">
            <option value="" :selected="!value(facet.key)">All</option>
            <option v-for="option in facet.options" :key="option.value" :value="option.value" :selected="option.value === value(facet.key)">{{ option.label }}</option>
          </select>
        </div>
      </div>
    </section>
    <section class="directory-results">
      <div class="section-head">
        <h2 class="section-heading">App directory</h2>
        <span aria-live="polite" class="result-count">{{ filtered.length }} {{ filtered.length === 1 ? 'app' : 'apps' }}</span>
      </div>
      <div v-if="visible.length" class="app-grid"><ExploreAppCard v-for="app in visible" :key="app.slug" :app="app" /></div>
      <div v-else class="empty-panel">
        <span aria-hidden="true" class="feature-icon icon-search" /><h3>No matching apps</h3>
        <p>Try another name or clear your filters to see the directory.</p>
        <NuxtLink to="/explore" class="site-button">Clear search and filters</NuxtLink>
      </div>
      <nav v-if="filtered.length" class="pagination" aria-label="Directory pagination">
        <NuxtLink v-if="page > 1" :to="destination({ page: page > 2 ? String(page - 1) : undefined })">← Previous</NuxtLink>
        <span v-else aria-disabled="true">← Previous</span>
        <span>Page {{ page }} of {{ pages }}</span>
        <NuxtLink v-if="page < pages" :to="destination({ page: String(page + 1) })">Next →</NuxtLink>
        <span v-else aria-disabled="true">Next →</span>
      </nav>
    </section>
  </div>
</template>
