<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'The site privacy notice is pending publication.'
usePublicSeo('Site Privacy Notice | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage title="Site privacy notice" :intro="intro" />
</template>
