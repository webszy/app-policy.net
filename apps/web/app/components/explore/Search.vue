<script setup lang="ts">
const props = withDefaults(defineProps<{ path?: string, keyword?: string, placeholder?: string, filters?: Record<string, string>, live?: boolean }>(), { path: '/explore', keyword: '', placeholder: 'Search apps or developers…', filters: () => ({}) })
const route = useRoute()
const input = ref(props.keyword)
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => route.fullPath, () => { clearTimeout(timer); input.value = typeof route.query.q === 'string' ? route.query.q : '' })
watch(() => props.keyword, keyword => { input.value = keyword })
onBeforeUnmount(() => clearTimeout(timer))
function submit() {
  clearTimeout(timer)
  const q = input.value.trim()
  if (props.live && q === props.keyword) return
  return navigateTo({ path: props.path, query: { ...props.filters, q: q || undefined } })
}
function schedule(event: Event) {
  input.value = (event.target as HTMLInputElement).value
  clearTimeout(timer)
  if (props.live && !(event as InputEvent).isComposing) timer = setTimeout(submit, 350)
}
</script>

<template>
  <form :action="path" method="get" role="search" class="search-bar" @submit.prevent="submit">
    <span aria-hidden="true" class="glass-icon" />
    <label class="sr-only" for="policy-search">Search apps or developers</label>
    <input id="policy-search" :value="input" type="search" name="q" :placeholder="placeholder" autocomplete="off" @input="schedule" @compositionend="schedule">
    <button v-if="live && input" type="button" class="search-clear" aria-label="Clear search" @click="input = ''; submit()">×</button>
    <input v-for="(value, key) in filters" :key="key" type="hidden" :name="key" :value="value">
    <button class="site-button solid" type="submit">Search <span aria-hidden="true">→</span></button>
  </form>
</template>
