<script setup lang="ts">
definePageMeta({ layout: 'document', key: route => route.path })
const entry = await useExploreDocument('privacy-policy')
</script>

<template>
  <DocumentLegalPage :app="entry.app" :doc="entry.doc" />
</template>
