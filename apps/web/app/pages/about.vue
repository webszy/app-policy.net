<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'app-policy gives independent developers and app teams a place to read legal documents and prepare their own.'
usePublicSeo('About app-policy | Legal documents for app developers', intro)
</script>

<template>
  <SiteInfoPage label="About" title="Legal documents for app developers." :intro="intro">
    <section><h2>What we're building</h2><p><NuxtLink to="/explore">Explore</NuxtLink> pairs each app with its available documents, language and original sources. The current directory uses fictional examples.</p><p><NuxtLink to="/host">Host</NuxtLink> is our workspace for writing, previewing and exporting Markdown drafts. Public publishing is planned.</p><p>The planned <NuxtLink to="/clauses">clause library</NuxtLink> will help readers compare individual topics. <NuxtLink to="/analyze">Analyze</NuxtLink> will help developers document what their apps do before writing a draft.</p></section>
    <section><h2>Who it's for</h2><p>An independent developer can start with one app and its privacy policy. A small team or mobile studio can use the directory to see how other documents are organized before drafting its own.</p></section>
    <section><h2>Our approach</h2><p>Start with the features people use, the data those features need and who receives it. When reading a reference, check its source and dates. The developer’s original document is the place to verify the authoritative text.</p><div class="content-actions"><NuxtLink to="/explore">Explore app policies →</NuxtLink><NuxtLink to="/host">See the document workspace →</NuxtLink></div></section>
  </SiteInfoPage>
</template>
