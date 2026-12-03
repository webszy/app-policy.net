<script setup lang="ts">
definePageMeta({ layout: 'document', key: route => route.path })
const entry = await useExploreDocument('terms-of-service')
</script>

<template>
  <DocumentLegalPage :entry="entry" />
</template>
