<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'Formal terms for using app-policy.net are pending publication. This page explains the current scope of the service.'
usePublicSeo('Site Terms of Service | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage title="Site terms of service" label="Terms of Service" status="Pending publication" :intro="intro">
    <section><h2>Your workspace documents</h2><p>Where accounts are enabled, developers can create and edit their own private Markdown drafts, preview them and export a copy. Public hosting and shareable policy URLs are planned.</p></section>
    <section><h2>Directory references</h2><p>Explore labels fictional examples and identifies original sources where available. An app developer’s original agreement governs its own service. Directory examples illustrate document structure. Developers should review permissions before reusing someone else’s text.</p></section>
    <section><h2>Corrections and legal questions</h2><p>Use <NuxtLink to="/support">Support</NuxtLink> to flag a source, request a correction or report a removal concern. Product examples provide general information. Questions about obligations for a particular app require an assessment of its actual practices.</p></section>
  </SiteInfoPage>
</template>
