<script setup lang="ts">
import type { ExploreProfile } from '~/services/explore-profile'
const props = defineProps<{ profile: ExploreProfile }>()
const app = computed(() => props.profile.app)
const info = computed(() => [
  ['Developer', app.value.developer], ['Category', app.value.category], ['Platform', app.value.platforms.join(', ')],
  ['Store regions', app.value.storeRegions.join(', ')], ['App Store ID', app.value.appStoreId], ['Bundle ID', app.value.identifier],
].filter(([, value]) => value))
const languages = computed(() => [...new Set(props.profile.documents.map(doc => doc.language).filter(Boolean))].join(', '))
</script>

<template>
  <aside class="profile-sidebar">
    <section v-if="info.length"><h2>App information</h2><dl class="profile-facts"><div v-for="[label, value] in info" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div></dl></section>
    <section id="official-sources"><h2>Official sources</h2>
      <ul v-if="profile.sources.length" class="profile-sources"><li v-for="source in profile.sources" :key="source.id"><a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }} ↗</a><small>{{ source.host }}</small></li></ul>
      <p v-else>No official source links are listed for this app.</p>
    </section>
    <section v-if="app.isExample || languages"><h2>Dataset information</h2><dl class="profile-facts">
      <div v-if="app.isExample"><dt>Data source</dt><dd>Fictional example</dd></div>
      <div v-if="languages"><dt>Document languages</dt><dd>{{ languages }}</dd></div>
    </dl></section>
  </aside>
</template>
