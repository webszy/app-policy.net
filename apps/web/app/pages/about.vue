<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'app-policy brings app policy examples and private Markdown workspaces together for developers.'
usePublicSeo('About | app-policy', intro)
</script>

<template>
  <SiteInfoPage title="About" :intro="intro">
    <h2>The example collection</h2><p>Explore contains fictional apps and original documents written to demonstrate the reader. Each app lists its available document types.</p>
    <NuxtLink to="/explore" class="text-link">Browse Explore →</NuxtLink>
    <h2>Your app workspace</h2><p>Sign in to organize apps, write drafts, and preview or export Markdown documents.</p>
    <NuxtLink to="/host" class="text-link">See hosting features →</NuxtLink>
  </SiteInfoPage>
</template>
