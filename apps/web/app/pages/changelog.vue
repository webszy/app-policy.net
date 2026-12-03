<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'Product release notes are pending publication.'
usePublicSeo('Changelog | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage title="Changelog" :intro="intro" />
</template>
