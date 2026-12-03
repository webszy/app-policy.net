<script setup lang="ts">
import { changelog } from '~/data/changelog'
definePageMeta({ layout: 'public' })
const intro = 'Product changes recorded in the project repository. Dates refer to code commits.'
usePublicSeo('Product Changelog | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage title="Changelog" :intro="intro"><section v-for="entry in changelog" :key="entry.commit"><time :datetime="entry.date">{{ entry.label }}</time><h2>{{ entry.title }}</h2><p>{{ entry.summary }}</p><div class="content-actions"><a :href="`https://github.com/webszy/app-policy.net/commit/${entry.commit}`" target="_blank" rel="noopener noreferrer">View commit {{ entry.commit }} ↗</a></div></section></SiteInfoPage>
</template>
