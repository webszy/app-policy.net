<script setup lang="ts">
import '~/assets/css/profile.css'
import { getExploreProfile } from '~/services/explore-profile'

definePageMeta({ layout: 'public', key: route => route.path })
const slug = String(useRoute().params.appSlug)
const { data, status, refresh } = await useLazyAsyncData(`explore:profile:${slug}`, () => getExploreProfile(slug))
const profile = computed(() => data.value?.profile)
const missing = computed(() => status.value === 'success' && !profile.value)
if (import.meta.server) {
  if (missing.value) setResponseStatus(404)
  if (status.value === 'error') setResponseStatus(500)
}
usePublicSeo(() => profile.value?.title ?? (missing.value ? 'App not found | app-policy' : 'App legal information | app-policy'),
  () => profile.value?.description ?? 'App legal documents and their original sources.', { noindex: true })
</script>

<template>
  <div class="public-design app-profile"><div class="design-width">
    <div v-if="status === 'error'" class="profile-message" role="alert"><h1>Unable to load this app.</h1><button class="site-button" @click="refresh()">Retry</button></div>
    <div v-else-if="missing" class="profile-message"><h1>App not found.</h1><p>This app is not available in our directory.</p><NuxtLink class="site-button" to="/explore">Back to Explore</NuxtLink></div>
    <ProfileOverview v-else-if="profile" :profile="profile" />
    <div v-else role="status" aria-label="Loading app profile" class="profile-loading"><div class="profile-header"><i /><b /></div><div class="profile-columns"><i /><i /></div></div>
  </div></div>
</template>
