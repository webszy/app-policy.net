<script setup lang="ts">
import type { DocumentHeading } from '~~/shared/utils/markdown'
defineProps<{ headings: DocumentHeading[], active?: string }>()
</script>

<template>
  <nav aria-label="On this page" class="policy-toc">
    <p class="reader-label">On this page</p>
    <ol class="policy-links"><li v-for="heading in headings" :key="heading.id" :style="{ '--depth': heading.level - 2 }"><a :href="`#${heading.id}`" :aria-current="active === heading.id ? 'location' : undefined">{{ heading.text }}</a></li></ol>
    <a class="reader-back toc-top" href="#document-top">↑ Back to top</a>
  </nav>
</template>
