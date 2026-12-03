<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'Find a policy, return to a draft or report a problem with the directory.'
usePublicSeo('Support & Getting Started | app-policy', intro)
const questions = [
  ['What is app-policy?', 'A directory for reading app legal documents and a workspace for writing your own.'],
  ['Where do the examples come from?', 'The current directory contains fictional apps and documents written to demonstrate the reader. They are marked as samples.'],
  ['How do I check the current official version?', 'Follow View original when a source is available. Last checked describes a directory check. Look for the effective date and any amendments in the developer’s original text.'],
  ['Can I reuse another app’s privacy policy?', 'Use examples to identify topics to investigate. Write your draft around your own app’s features, data handling and service providers. Check the source’s reuse terms before copying any text.'],
  ['How do I manage my documents?', 'In a configured workspace, sign in, open My Apps and choose an app and document. The editor saves drafts and lets you preview or export Markdown.'],
  ['How do I report an incorrect document?', 'Use the project issue tracker below. Include the affected page URL, the incorrect detail and a public source for the correction.'],
]
</script>

<template>
  <SiteInfoPage label="Support" title="How can we help?" :intro="intro">
    <section><h2>Getting started</h2><p><NuxtLink to="/explore">Search Explore</NuxtLink> by app or developer. Open an app to see its sources, or choose a document to jump straight to the reader.</p><p>For your own app, <NuxtLink to="/host">check workspace features</NuxtLink> and open your document from My Apps. Use Export Markdown to take a copy with you.</p></section>
    <section><h2>Frequently asked questions</h2><details v-for="[question, answer] in questions" :key="question"><summary>{{ question }}</summary><p>{{ answer }}</p></details></section>
    <section><h2>Report an issue</h2><p>Use GitHub Issues for incorrect app information, broken source links, outdated documents, corrections, removal requests or technical problems. Reports are public. Share the affected URL and keep account details and private drafts out of the report.</p><div class="content-actions"><a href="https://github.com/webszy/app-policy.net/issues" target="_blank" rel="noopener noreferrer">Open the project issue tracker ↗</a></div></section>
  </SiteInfoPage>
</template>
