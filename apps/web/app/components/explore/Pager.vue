<script setup lang="ts">
import type { ExploreParams } from '~/types/explore'
const props = defineProps<{ path: string, page: number, pages: number, total: number, pageSize: number, params: ExploreParams }>()
const visible = computed(() => [...new Set([1, props.page - 1, props.page, props.page + 1, props.pages])].filter(n => n >= 1 && n <= props.pages).sort((a, b) => a - b))
const target = (n: number) => ({ path: props.path, query: { ...props.params, page: n > 1 ? String(n) : undefined }, hash: '#results' })
</script>

<template>
  <div class="directory-pager"><p>Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, total) }} of {{ total }} {{ total === 1 ? 'app' : 'apps' }}</p>
    <nav v-if="pages > 1" aria-label="Directory pagination">
      <NuxtLink v-if="page > 1" :to="target(page - 1)" aria-current="false">← Previous</NuxtLink><span v-else aria-disabled="true">← Previous</span>
      <template v-for="(n, i) in visible" :key="n"><span v-if="i && n - visible[i - 1]! > 1" aria-hidden="true">…</span><NuxtLink :to="target(n)" :aria-label="`Page ${n}`" :aria-current="n === page ? 'page' : 'false'">{{ n }}</NuxtLink></template>
      <NuxtLink v-if="page < pages" :to="target(page + 1)" aria-current="false">Next →</NuxtLink><span v-else aria-disabled="true">Next →</span>
    </nav>
  </div>
</template>
