<script setup lang="ts">
import type { ProfileDocument } from '~/utils/explore-documents'
const props = defineProps<{ doc: ProfileDocument }>()
const metadata = computed(() => [
  ['Original source', props.doc.sourceUrl && new URL(props.doc.sourceUrl).hostname],
  ['Language', props.doc.language], ['Store region', props.doc.storeRegion],
  ['Last checked', props.doc.lastCheckedAt], ['Collected at', props.doc.collectedAt], ['Effective date', props.doc.effectiveDate],
].filter(([, value]) => value))
</script>

<template>
  <article class="profile-document">
    <header><span class="feature-icon icon-file" aria-hidden="true" /><h3>{{ doc.title }}</h3></header>
    <p v-if="!doc.reader" class="profile-status">{{ doc.status }}</p>
    <dl v-if="metadata.length" class="profile-facts"><div v-for="[label, value] in metadata" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div></dl>
    <div v-if="doc.reader || doc.sourceUrl" class="profile-actions">
      <NuxtLink v-if="doc.reader" :to="doc.reader" :aria-label="`Read document: ${doc.title}`">Read document <span aria-hidden="true">→</span></NuxtLink>
      <a v-if="doc.sourceUrl" :href="doc.sourceUrl" target="_blank" rel="noopener noreferrer">View original ↗</a>
    </div>
  </article>
</template>
