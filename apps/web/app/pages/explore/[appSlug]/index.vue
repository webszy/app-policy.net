<script setup lang="ts">
import { documentNames } from '~/types/explore'
import { publicWebUrl } from '~/utils/explore'

definePageMeta({ layout: 'public', key: route => route.path })
const app = await useExploreApp()
const available = app.documentTypes.map(type => documentNames[type]).join(' & ')
usePublicSeo(`${app.name} — ${available || 'App Overview'} | app-policy`, `Explore ${available || 'the app overview'} for ${app.name} by ${app.developer}.`, { noindex: true })
const sources = [
  { label: 'Developer website', url: publicWebUrl(app.developerWebsite) },
  { label: 'App Store URL', url: publicWebUrl(app.storeUrl) },
].filter(source => source.url)
const officialSources = [
  ...sources,
  ...app.documents.map(doc => ({ label: doc.title, url: publicWebUrl(doc.sourceUrl) })).filter(source => source.url),
]
</script>

<template>
  <div class="site-width detail-page">
    <SiteBreadcrumb :items="[{ label: 'Explore', to: '/explore' }, { label: app.name }]" />
    <header class="app-heading">
      <ExploreAppIcon :app="app" />
      <div><p v-if="app.isExample" class="eyebrow">Fictional app</p><h1>{{ app.name }}</h1><p>{{ app.developer }}</p></div>
    </header>
    <div class="app-details-grid">
      <div>
        <section>
          <h2 class="section-heading">Available documents</h2>
          <div class="doc-card-list"><ExploreDocumentCard v-for="doc in app.documents" :key="doc.type" :doc="doc" :slug="app.slug" /></div>
        </section>
        <section id="official-sources" class="sources-section">
          <h2 class="section-heading">Official sources</h2>
          <ul v-if="officialSources.length">
            <li v-for="source in officialSources" :key="source.label"><a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }} ↗</a></li>
          </ul>
          <p v-else>No official source links are listed for this app.</p>
        </section>
      </div>
      <aside class="info-panel">
        <h2>App information</h2>
        <dl>
          <template v-if="app.category"><dt>Category</dt><dd>{{ app.category }}</dd></template>
          <template v-if="app.platforms.length"><dt>Platform</dt><dd>{{ app.platforms.join(', ') }}</dd></template>
          <template v-if="app.storeRegions.length"><dt>Store region</dt><dd>{{ app.storeRegions.join(', ') }}</dd></template>
          <template v-if="app.identifier"><dt>App identifier</dt><dd><code>{{ app.identifier }}</code></dd></template>
          <template v-for="source in sources" :key="source.label"><dt>{{ source.label }}</dt><dd><a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.url }}</a></dd></template>
        </dl>
      </aside>
    </div>
  </div>
</template>
