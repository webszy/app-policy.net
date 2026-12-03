<script setup lang="ts">
import type { ExploreAppSummary, ExploreDocument } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { explorePath, publicWebUrl } from '~/utils/explore'
import { renderDocumentMarkdown } from '~~/shared/utils/markdown'

const { app, doc } = defineProps<{ app: ExploreAppSummary, doc: ExploreDocument }>()
const { headings, html } = renderDocumentMarkdown(doc.markdown)
const original = publicWebUrl(doc.sourceUrl)
const overview = explorePath(app.slug)
usePublicSeo(`${app.name} ${doc.title} | app-policy`, `Read the ${doc.title} for ${app.name}${app.isExample ? ', a fictional example in Explore' : ''}.`, { noindex: true, article: true })
</script>

<template>
  <div>
    <SiteBreadcrumb :items="[{ label: 'Explore', to: '/explore' }, { label: app.name, to: overview }, { label: doc.title }]" />
    <div class="reader-grid">
      <DocumentAside id="app-navigation" class="reader-app-nav" label="App navigation">
        <div class="reader-app"><ExploreAppIcon :app="app" /><strong>{{ app.name }}</strong></div>
        <ul class="reader-links">
          <li><NuxtLink :to="overview">App overview</NuxtLink></li>
          <li v-for="kind in app.documentTypes" :key="kind">
            <NuxtLink :to="explorePath(app.slug, kind)" :aria-current="kind === doc.type ? 'page' : undefined">{{ documentNames[kind] }}</NuxtLink>
          </li>
          <li><NuxtLink :to="`${overview}#official-sources`">Official sources</NuxtLink></li>
        </ul>
      </DocumentAside>
      <article class="reader-document">
        <header>
          <p v-if="app.isExample" class="eyebrow">Fictional sample document</p>
          <h1>{{ doc.title }}</h1>
          <dl class="document-meta">
            <div><dt>App</dt><dd><NuxtLink :to="overview">{{ app.name }}</NuxtLink></dd></div>
            <div v-if="doc.language"><dt>Language</dt><dd>{{ doc.language }}</dd></div>
            <div v-if="doc.lastCheckedAt"><dt>Last checked</dt><dd><time :datetime="doc.lastCheckedAt">{{ doc.lastCheckedAt }}</time></dd></div>
            <div v-if="original"><dt>Original source</dt><dd><a :href="original" target="_blank" rel="noopener noreferrer">View source ↗</a></dd></div>
          </dl>
        </header>
        <!-- The shared Markdown renderer escapes raw HTML and validates links before emitting markup. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="legal-prose" v-html="html" />
      </article>
      <DocumentAside v-if="headings.length" id="document-contents" class="reader-toc" label="On this page">
        <ol class="reader-links">
          <li v-for="heading in headings" :key="heading.id" :class="{ nested: heading.level > 2 }">
            <a :href="`#${heading.id}`">{{ heading.text }}</a>
          </li>
        </ol>
      </DocumentAside>
    </div>
  </div>
</template>
