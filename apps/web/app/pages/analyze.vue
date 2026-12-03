<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'A planned workflow for turning app features and data practices into a clearer starting point for legal documents.'
usePublicSeo('App Privacy Analysis | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage label="Analyze" status="Coming soon" title="Understand your app before writing its privacy policy." :intro="intro">
    <section><h2>Planned analysis workflow</h2><ol><li>Describe the app or start from a product requirements document.</li><li>Identify the data practices associated with each feature.</li><li>Confirm how the app and its service providers actually behave.</li><li>Use the confirmed details to prepare a document draft.</li></ol></section>
    <section><h2>Practices to review</h2><ul class="topic-list"><li>Accounts and authentication</li><li>Personal information</li><li>Local and cloud storage</li><li>Advertising and analytics</li><li>AI services and third-party SDKs</li><li>Data retention and deletion</li></ul></section>
    <section><h2>Work with documents today</h2><p>Read a sample in Explore or see how the workspace handles private drafts.</p><div class="content-actions"><NuxtLink to="/explore">Explore app policies →</NuxtLink><NuxtLink to="/host">Visit Host →</NuxtLink></div></section>
  </SiteInfoPage>
</template>
