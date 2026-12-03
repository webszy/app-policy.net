<script setup lang="ts">
import type { ReaderEntry } from '~/services/explore-reader'
import { documentNames } from '~/types/explore'
import { explorePath } from '~/utils/explore'
import { renderDocumentMarkdown } from '~~/shared/utils/markdown'

const { entry } = defineProps<{ entry: ReaderEntry }>()
const { app, doc } = entry
const title = documentNames[doc.type]
const overview = explorePath(app.slug)
const readable = doc.status === 'Available'
const representations = { original: 'Original document', archive: 'Archived reference', summary: 'Document summary' }
const sourceLabel = app.isExample ? 'Sample document' : doc.representation && representations[doc.representation]
const description = readable
  ? `Read the ${title.toLowerCase()} for ${app.name}${sourceLabel ? ` (${sourceLabel.toLowerCase()})` : ''}.`
  : `${title} for ${app.name}. ${doc.status === 'Source only' ? 'Visit the original source provided by the developer.' : 'The text has not been collected.'}`
usePublicSeo(`${app.name} ${title} | app-policy`, description, { article: true, noindex: true })
const { html, headings } = renderDocumentMarkdown(readable ? entry.markdown : '')
const article = useTemplateRef('article')
const active = useDocumentSection(headings, article)
const panel = ref<'Documents' | 'On this page'>()
const message = ref('')
let timer: ReturnType<typeof setTimeout>
async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    message.value = 'Link copied.'
  } catch { message.value = 'Unable to copy. Copy the address from your browser.' }
  clearTimeout(timer)
  timer = setTimeout(() => { message.value = '' }, 3200)
}
onBeforeUnmount(() => clearTimeout(timer))
const metadata = [
  ['Language', doc.language], ['Store region', doc.storeRegion], ['Collected at', doc.collectedAt],
  ['Last checked', doc.lastCheckedAt], ['Effective date', doc.effectiveDate],
].filter(([, value]) => value)
function follow(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  const link = event.target.closest('a')
  if (!link) return
  panel.value = undefined
  const fragment = link.getAttribute('href')
  if (fragment?.startsWith('#')) {
    nextTick(() => document.getElementById(fragment.slice(1))?.focus({ preventScroll: true }))
  }
}
</script>

<template>
  <div class="reader-grid policy-grid">
    <aside class="policy-app-rail"><DocumentNavigation :entry="entry" /></aside>
    <article id="document-top" ref="article" tabindex="-1" class="policy-article">
      <header>
        <SiteBreadcrumb :items="[{ label: 'Explore', to: '/explore' }, { label: app.name, to: overview }, { label: title }]" />
        <h1>{{ title }}</h1><p v-if="doc.title !== title" class="reader-original-title">{{ doc.title }}</p>
        <dl class="document-meta"><div><dt>App</dt><dd><NuxtLink :to="overview">{{ app.name }}</NuxtLink></dd></div>
          <div v-for="[label, value] in metadata" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
        </dl>
        <div class="policy-actions"><a v-if="doc.sourceUrl" :href="doc.sourceUrl" target="_blank" rel="noopener noreferrer">View original ↗</a><button type="button" @click="copyLink">Copy link</button><span role="status" class="reader-feedback" :class="{ visible: message }">{{ message }}</span></div>
        <p v-if="app.isExample" class="reader-notice"><strong>Sample document</strong> · Fictional example for {{ app.name }}.</p>
        <p v-else-if="readable" class="reader-notice"><template v-if="sourceLabel"><strong>{{ sourceLabel }}</strong> · </template>For the authoritative version, refer to the document provided by the app developer.</p>
      </header>
      <div class="reader-mobile-tools"><button class="open-docs" type="button" aria-haspopup="dialog" @click="panel = 'Documents'">Documents</button><button v-if="headings.length" type="button" aria-haspopup="dialog" @click="panel = 'On this page'">On this page</button></div>
      <!-- The shared renderer escapes raw HTML, suppresses images and validates links. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-if="readable" class="legal-prose" v-html="html" />
      <section v-else class="reader-unavailable"><h2>{{ doc.status === 'Source only' ? 'Read the original document' : 'Document not collected yet' }}</h2><p>{{ doc.status === 'Source only' ? "This document is available from the app developer’s official website." : 'The directory has not collected the text of this document.' }}</p></section>
      <a v-if="headings.length" class="reader-mobile-top reader-back" href="#document-top">↑ Back to top</a>
    </article>
    <aside v-if="headings.length" class="policy-toc-rail"><DocumentToc :headings="headings" :active="active" /></aside>
    <SiteSheet v-if="panel" :title="panel" :desktop-query="panel === 'Documents' ? '(min-width: 901px)' : '(min-width: 1200px)'" class="reader-sheet" @close="panel = undefined">
      <div @click="follow"><DocumentNavigation v-if="panel === 'Documents'" :entry="entry" /><DocumentToc v-else :headings="headings" :active="active" /></div>
    </SiteSheet>
  </div>
</template>
