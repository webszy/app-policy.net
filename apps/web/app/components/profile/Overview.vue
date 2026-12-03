<script setup lang="ts">
import type { ExploreProfile } from '~/services/explore-profile'
import { explorePath } from '~/utils/explore'
const props = defineProps<{ profile: ExploreProfile }>()
const app = computed(() => props.profile.app)
const breadcrumbs = computed(() => [
  { label: 'Explore', to: '/explore' },
  ...(app.value.category ? [{ label: app.value.category, to: props.profile.categoryPath }] : []),
  { label: app.value.name },
])
const available = computed(() => props.profile.documents.some(doc => doc.reader || doc.sourceUrl))
</script>

<template>
  <SiteBreadcrumb :items="breadcrumbs" />
  <header class="profile-header">
    <ExploreAppIcon :app="app" />
    <div><p v-if="app.isExample" class="profile-caption">Fictional app</p>
      <h1>{{ app.name }}</h1><p v-if="app.developer" class="profile-developer">{{ app.developer }}</p>
      <p v-if="app.category || app.platforms.length" class="profile-meta">{{ [app.category, ...app.platforms].filter(Boolean).join(' · ') }}</p>
      <div v-if="profile.appSources.length" class="profile-actions"><a v-for="source in profile.appSources" :key="source.label" :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }} ↗</a></div>
    </div>
  </header>
  <div class="profile-columns">
    <section class="profile-documents"><h2>Legal documents</h2><p>Explore the legal documents available for this app.</p>
      <div v-if="!available" class="profile-empty"><h3>No documents available yet.</h3><p>Legal documents for this app have not been collected or made available in our directory.</p></div>
      <ExploreDocumentCard v-for="doc in profile.documents" :key="doc.id" :doc="doc" />
    </section>
    <ProfileSidebar :profile="profile" />
  </div>
  <section v-if="profile.related.length" class="profile-related"><h2>Related apps</h2>
    <div class="profile-related-list"><NuxtLink v-for="other in profile.related" :key="other.slug" :to="explorePath(other.slug)"><ExploreAppIcon :app="other" /><span><strong>{{ other.name }}</strong><small>{{ other.developer }}</small></span><i aria-hidden="true">→</i></NuxtLink></div>
    <NuxtLink :to="profile.categoryPath" class="profile-more">Explore more apps →</NuxtLink>
  </section>
  <p class="profile-notice">app-policy is an independent directory of app legal documents. For the authoritative version of a policy, please refer to the original source provided by the app developer.</p>
</template>
