<script setup lang="ts">
import type { ExploreDocumentInfo } from '~/types/explore'
import { explorePath } from '~/utils/explore'
defineProps<{ slug: string, doc: ExploreDocumentInfo }>()
</script>

<template>
  <NuxtLink :to="explorePath(slug, doc.type)" class="document-card">
    <span class="feature-icon icon-file" aria-hidden="true" />
    <span><strong>{{ doc.title }}</strong><small v-if="doc.language">{{ doc.language }}</small></span>
    <span aria-hidden="true" class="document-arrow">→</span>
  </NuxtLink>
</template>
