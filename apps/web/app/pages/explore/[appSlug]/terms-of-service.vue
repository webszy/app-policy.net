<script setup lang="ts">
definePageMeta({ layout: 'document', key: route => route.path })
const entry = await useExploreDocument('terms-of-service')
</script>

<template>
  <DocumentLegalPage :app="entry.app" :doc="entry.doc" />
</template>
