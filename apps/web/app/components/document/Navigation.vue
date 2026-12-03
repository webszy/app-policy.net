<script setup lang="ts">
import type { ReaderEntry } from '~/services/explore-reader'
import { explorePath } from '~/utils/explore'
const { entry } = defineProps<{ entry: ReaderEntry }>()
const overview = explorePath(entry.app.slug)
</script>

<template>
  <nav aria-label="App navigation" class="policy-nav">
    <NuxtLink to="/explore" class="reader-back">← Back to Explore</NuxtLink>
    <NuxtLink :to="overview" class="policy-identity"><ExploreAppIcon :app="entry.app" /><span><strong>{{ entry.app.name }}</strong><small v-if="entry.app.developer">{{ entry.app.developer }}</small><small v-if="entry.app.category">{{ entry.app.category }}</small></span></NuxtLink>
    <p class="reader-label">Documents</p>
    <ul class="policy-links">
      <template v-for="item in entry.documents" :key="item.id">
        <li v-if="item.reader"><NuxtLink :to="item.reader" :aria-current="item.id === entry.doc.id ? 'page' : undefined">{{ item.title }}</NuxtLink></li>
        <li v-else-if="item.sourceUrl"><a :href="item.sourceUrl" target="_blank" rel="noopener noreferrer">{{ [item.title, item.storeRegion, item.language].filter(Boolean).join(' · ') }} ↗</a></li>
      </template>
    </ul>
    <ul class="policy-links app-resources"><li><NuxtLink :to="overview">App overview</NuxtLink></li><li><NuxtLink :to="`${overview}#official-sources`">Official sources</NuxtLink></li>
      <li v-for="source in entry.sources" :key="source.label"><a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }} ↗</a></li>
    </ul>
  </nav>
</template>
