<script setup lang="ts">
import '~/assets/css/home.css'
import { getExploreDocument, listFeaturedApps } from '~/services/explore'

definePageMeta({ layout: 'public' })
usePublicSeo('App Privacy Policies & Legal Documents | app-policy', 'Explore app privacy policies and terms of service, manage your legal documents, and host policies for your apps.')
const { data, error } = await useAsyncData('home:explore', async () => {
  const apps = await listFeaturedApps()
  const sample = apps.find(app => app.isExample && app.documentTypes.includes('privacy-policy'))
  const preview = sample ? await getExploreDocument(sample.slug, 'privacy-policy') : null
  return { apps, preview }
})
if (error.value) throw error.value
</script>

<template>
  <div class="policy-home public-design">
    <SiteBreadcrumb :items="[]" />
    <HomeHero />
    <HomeProductPreview v-if="data?.preview" :apps="data.apps" :app="data.preview.app" :doc="data.preview.doc" />
    <HomeExploreApps :apps="data?.apps ?? []" />
    <HomeCapabilities />
    <HomeWorkflow />
    <HomeHosting />
    <HomeCta />
  </div>
</template>
