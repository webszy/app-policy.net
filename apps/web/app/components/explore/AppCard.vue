<script setup lang="ts">
import type { ExploreAppSummary } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { explorePath } from '~/utils/explore'
defineProps<{ app: ExploreAppSummary }>()
</script>

<template>
  <article class="app-card">
    <div class="card-identity">
      <ExploreAppIcon :app="app" />
      <div><h3>{{ app.name }}</h3><p>{{ app.developer }}</p></div>
    </div>
    <p class="app-platforms">{{ [app.category, ...app.platforms].filter(Boolean).join(' · ') }}</p>
    <ul class="document-tags" aria-label="Available documents">
      <li v-for="type in app.documentTypes" :key="type">{{ documentNames[type] }}</li>
    </ul>
    <NuxtLink :to="explorePath(app.slug)" class="card-link" :aria-label="`View app: ${app.name}`">
      View app <span aria-hidden="true">↗</span>
    </NuxtLink>
  </article>
</template>
