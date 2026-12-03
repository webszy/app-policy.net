<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'The site terms of service are pending publication.'
usePublicSeo('Site Terms of Service | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage title="Site terms of service" :intro="intro" />
</template>
