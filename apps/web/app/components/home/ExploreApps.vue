<script setup lang="ts">
import type { ExploreAppSummary } from '~/types/explore'
defineProps<{ apps: ExploreAppSummary[] }>()
</script>

<template>
  <section class="landing-section"><div class="design-width">
    <p class="section-kicker">Explore apps</p>
    <h2>Explore real-world app policies.</h2>
    <p class="section-intro">Discover how apps describe their data practices, privacy policies, and terms of service.</p>
    <p v-if="apps.some(app => app.isExample)" class="sample-note">{{ apps.every(app => app.isExample) ? 'Demo collection · Fictional apps with original sample documents.' : 'Cards marked Demo contain fictional sample documents.' }}</p>
    <div class="app-grid"><div v-for="app in apps" :key="app.slug"><span v-if="app.isExample && !apps.every(item => item.isExample)" class="demo-label">Demo</span><ExploreAppCard :app="app" /></div></div>
    <NuxtLink to="/explore" class="section-link">Explore all apps <span aria-hidden="true">→</span></NuxtLink>
  </div></section>
</template>
