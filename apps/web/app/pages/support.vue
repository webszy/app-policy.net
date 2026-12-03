<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'Find your way around the example directory and your private app workspace.'
usePublicSeo('Support | app-policy', intro)
</script>

<template>
  <SiteInfoPage title="Support" :intro="intro">
    <h2>Find an example policy</h2><p>Search Explore by app or developer name. Pick a category, platform, store region, or document type to narrow the results.</p>
    <NuxtLink to="/explore" class="text-link">Open the directory →</NuxtLink>
    <h2>Return to a draft</h2><p>Sign in with the account that owns your app. In My Apps, open the app and choose the document from its Documents tab.</p>
    <NuxtLink to="/dashboard" class="text-link">Open My Apps →</NuxtLink>
    <h2>Take a copy with you</h2><p>Use Export Markdown in the editor. On a narrow screen, open More actions to find the export option.</p>
  </SiteInfoPage>
</template>
