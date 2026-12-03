<script setup lang="ts">
import type { ExploreAppSummary } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { explorePath } from '~/utils/explore'
defineProps<{ app: ExploreAppSummary, directory?: boolean }>()
</script>

<template>
  <article class="app-card" :class="{ 'directory-entry': directory }">
    <div class="card-identity">
      <ExploreAppIcon :app="app" />
      <div><h3><NuxtLink v-if="directory" :to="explorePath(app.slug)">{{ app.name }}</NuxtLink><template v-else>{{ app.name }}</template></h3><p>{{ app.developer }}<template v-if="directory && app.category"> · {{ app.category }}</template><template v-if="directory && app.platforms.length"> · {{ app.platforms.join(' / ') }}</template></p></div>
    </div>
    <p v-if="!directory" class="app-platforms">{{ [app.category, ...app.platforms].filter(Boolean).join(' · ') }}</p>
    <ul class="document-tags" aria-label="Available documents">
      <li v-for="type in app.documentTypes" :key="type"><NuxtLink v-if="directory" :to="explorePath(app.slug, type)" :aria-label="`${app.name} ${documentNames[type]}`">{{ documentNames[type] }}</NuxtLink><template v-else>{{ documentNames[type] }}</template></li>
    </ul>
    <span v-if="directory" class="directory-entry-arrow" aria-hidden="true">→</span>
    <NuxtLink v-else :to="explorePath(app.slug)" class="card-link" :aria-label="`View app: ${app.name}`">
      View app <span aria-hidden="true">↗</span>
    </NuxtLink>
  </article>
</template>
