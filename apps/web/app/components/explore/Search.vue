<script setup lang="ts">
const props = withDefaults(defineProps<{ keyword?: string, placeholder?: string, filters?: Record<string, string> }>(), { keyword: '', placeholder: 'Search apps or developers…', filters: () => ({}) })
async function search(event: SubmitEvent) {
  const q = String(new FormData(event.currentTarget as HTMLFormElement).get('q') ?? '').trim()
  await navigateTo({ path: '/explore', query: { ...props.filters, q: q || undefined } })
}
</script>

<template>
  <form action="/explore" method="get" role="search" class="search-bar" @submit.prevent="search">
    <span aria-hidden="true" class="glass-icon" />
    <label class="sr-only" for="policy-search">Search apps or developers</label>
    <input id="policy-search" :value="keyword" type="search" name="q" :placeholder="placeholder" autocomplete="off">
    <input v-for="(value, key) in filters" :key="key" type="hidden" :name="key" :value="value">
    <button class="site-button solid" type="submit">Search <span aria-hidden="true">→</span></button>
  </form>
</template>
