<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'A planned reference library for understanding how privacy policies describe a particular practice.'
usePublicSeo('Privacy Policy Clause Library | app-policy', intro, { noindex: true })
const topics = ['Data collection', 'Data usage', 'Data sharing', 'Advertising', 'Analytics', 'Third-party services', 'AI processing', 'Data retention', 'Data deletion', 'Children’s privacy', 'User rights']
</script>

<template>
  <SiteInfoPage label="Clauses" status="Coming soon" title="Understand the building blocks of privacy policies." :intro="intro">
    <section><h2>Planned clause categories</h2><ul class="topic-list"><li v-for="topic in topics" :key="topic">{{ topic }}</li></ul></section>
    <section><h2>How the library will work</h2><p>Choose a topic, read a passage in context and follow it back to the source document. The planned library will keep each reference connected to its app, document and version.</p></section>
    <section><h2>Read a complete policy</h2><p>The Explore reader is available now. Browse a sample app and use its table of contents to find a topic within the full document.</p><div class="content-actions"><NuxtLink to="/explore">Explore app policies →</NuxtLink></div></section>
  </SiteInfoPage>
</template>
