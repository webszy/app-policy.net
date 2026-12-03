<script setup lang="ts">
import type { ExploreAppSummary, ExploreDocument } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { explorePath } from '~/utils/explore'
import { renderDocumentMarkdown, renderMarkdown } from '~~/shared/utils/markdown'

const props = defineProps<{ apps: ExploreAppSummary[], app: ExploreAppSummary, doc: ExploreDocument }>()
const contents = computed(() => renderDocumentMarkdown(props.doc.markdown).headings)
// Use the opening section from the actual sample in the miniature reading pane.
const excerpt = computed(() => renderMarkdown((props.doc.markdown.split(/\n(?=## )/)[0] ?? '').replace(/^## /, '### ')))
</script>

<template>
  <section class="design-width preview-section" aria-label="Product preview">
    <div class="demo-window">
      <div class="window-bar"><span class="window-dots" aria-hidden="true"><i /><i /><i /></span><span>app-policy <b>/</b> Explore</span><span class="demo-label">Demo workspace</span></div>
      <div class="window-panes">
        <div class="preview-nav"><p class="pane-label">Applications</p>
          <ul><li v-for="item in apps" :key="item.slug" :class="{ selected: item.slug === app.slug }"><ExploreAppIcon :app="item" />{{ item.name }}</li></ul>
          <p class="pane-label">Documents</p><ul><li v-for="kind in app.documentTypes" :key="kind"><span class="paper-icon" aria-hidden="true" />{{ documentNames[kind] }}</li></ul>
        </div>
        <div class="preview-paper">
          <p class="pane-label">{{ app.name }} · Fictional sample</p><h2>{{ doc.title }}</h2>
          <div class="preview-byline"><ExploreAppIcon :app="app" />{{ app.developer }}</div>
          <!-- Shared reader escapes HTML and validates links. -->
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="preview-excerpt" v-html="excerpt" />
          <NuxtLink :to="explorePath(app.slug, doc.type)" class="text-link">Open sample document <span aria-hidden="true">↗</span></NuxtLink>
        </div>
        <div class="preview-contents"><p class="pane-label">Contents</p><ol><li v-for="heading in contents" :key="heading.id" :class="{ nested: heading.level > 2 }">{{ heading.text }}</li></ol></div>
      </div>
    </div>
  </section>
</template>
