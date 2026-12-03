<script setup lang="ts">
import type { ExploreFacetGroup, ExploreFilters } from '~/types/explore'
const props = defineProps<{ groups: ExploreFacetGroup[], values: ExploreFilters, size: number }>()
const emit = defineEmits<{ close: [], apply: [filters: ExploreFilters] }>()
const draft = ref<ExploreFilters>({ ...props.values })
</script>

<template>
  <SiteSheet title="Filters" desktop-query="(min-width: 961px)" class="directory-sheet" @close="emit('close')">
    <ExploreFilters :groups="groups" :values="draft" :size="size" @change="(key, value) => draft[key] = value" @reset="draft = {}" />
    <template #footer><button type="button" class="site-button solid" @click="emit('apply', draft)">Apply filters</button></template>
  </SiteSheet>
</template>
