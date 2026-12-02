<script setup lang="ts">
import type { DocumentInfo } from '~~/shared/schemas/document'
import { renderMarkdown } from '~~/shared/utils/markdown'

const props = defineProps<{ content: string, theme: DocumentInfo['theme'] }>()
const html = computed(() => renderMarkdown(props.content))
</script>

<template>
  <!-- The shared renderer escapes HTML, filters links and replaces embedded images with text. -->
  <!-- eslint-disable-next-line vue/no-v-html -->
  <article class="policy-preview" :data-theme="theme" aria-label="Document preview" v-html="html" />
</template>

<style scoped>
.policy-preview { max-width: 47rem; margin: auto; padding: clamp(1rem,5vw,4rem); color: #192721; background: #fff; line-height: 1.75; overflow-wrap: anywhere; overflow-x: auto; min-height: 45vh; color-scheme: light; }
.policy-preview[data-theme='minimal'] { line-height: 1.5; font-size: .95rem; padding: 1.5rem; }
.policy-preview[data-theme='serif'] { font-family: Georgia, serif; font-size: 1.1rem; }
.policy-preview :deep(:is(h1,h2,h3,h4,h5,h6)) { font-weight: 650; margin-block: 1.2em .5em; line-height: 1.25; }
.policy-preview :deep(h1) { font-size: 2em; } .policy-preview :deep(h2) { font-size: 1.5em; } .policy-preview :deep(h3) { font-size: 1.25em; }
.policy-preview :deep(p) { margin: .7em 0; } .policy-preview :deep(a) { color: #165e4b; text-decoration: underline; }
.policy-preview :deep(ul) { list-style: disc; padding-left: 2em; } .policy-preview :deep(ol) { list-style: decimal; padding-left: 2em; }
.policy-preview :deep(blockquote) { border-left: 3px solid #a5b8b0; padding-left: 1em; } .policy-preview :deep(:is(td,th)) { border: 1px solid #ccd5cc; padding: .3em .6em; }
.policy-preview :deep(pre) { overflow-x: auto; }
</style>
