<script setup lang="ts">
definePageMeta({ layout: 'public' })
const intro = 'The formal privacy notice for app-policy.net is pending publication. The following product information describes how the directory and workspace operate.'
usePublicSeo('Site Privacy Notice | app-policy', intro, { noindex: true })
</script>

<template>
  <SiteInfoPage title="Site privacy notice" label="Privacy Policy" status="Pending publication" :intro="intro">
    <section><h2>Browsing the directory</h2><p>Explore search terms and filters appear in the page URL. Your choice of list or grid view is stored locally in your browser. Opening an external source takes you to the developer’s website.</p></section>
    <section><h2>Accounts and private drafts</h2><p>Where workspace sign-in is enabled, Clerk manages authentication. The server uses the session and account identifier to check ownership before reading or saving an app or draft.</p><p>The workspace stores app names, document titles, types, themes, Markdown content and draft revisions in Cloudflare D1. A signed-in owner can preview and export their documents.</p></section>
    <section><h2>Infrastructure and support</h2><p>The public site runs on Cloudflare Workers with operational observability enabled. The support page links to GitHub’s public issue tracker. Information you post there is visible on GitHub.</p><div class="content-actions"><NuxtLink to="/support">Support and reporting →</NuxtLink></div></section>
  </SiteInfoPage>
</template>
