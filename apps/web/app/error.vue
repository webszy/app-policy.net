<script setup lang="ts">
import type { NuxtError } from '#app'
const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error.statusCode === 404)
const messages: Record<string, string> = {
  'App not found': 'This app is not available in our directory.',
  'Document not found': 'This document is not available in our directory.',
  'Category not found': 'This category is not available in our directory.',
}
const title = computed(() => missing.value ? 'This page could not be found.' : 'Something went wrong.')
const description = computed(() => missing.value ? messages[props.error.statusMessage ?? ''] ?? 'The page may have moved or is no longer available.' : 'Please try again.')
useSeoMeta({ title: () => `${title.value} | app-policy`, description, robots: 'noindex, nofollow' })
</script>

<template>
  <SiteShell><div class="public-design"><div class="design-width"><section class="public-error"><p>{{ error.statusCode }}</p><h1>{{ title }}</h1><p>{{ description }}</p><div><a v-if="!missing" class="site-button solid" href="">Retry</a><a href="/" class="site-button">Back to home</a><a v-if="missing" href="/explore" class="site-button solid">Explore app policies</a></div></section></div></div></SiteShell>
</template>

<style scoped>
.public-error { padding-block: clamp(64px, 10vw, 140px); }
.public-error h1 { font-size: clamp(34px, 4vw, 54px); line-height: 1.1; letter-spacing: var(--display-tracking); margin-block: 9px 14px; }
.public-error p { color: var(--color-muted); }
.public-error div { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 24px; }
</style>
