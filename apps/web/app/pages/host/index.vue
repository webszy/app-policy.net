<script setup lang="ts">
definePageMeta({ layout: 'public' })
usePublicSeo('Privacy Policy Hosting for App Developers | app-policy', 'Create private Markdown drafts, organize documents by app, and preview your policies. Public policy publishing is planned.')
const features = [
  { title: 'App management', description: 'Give each app its own workspace and document list.' },
  { title: 'Markdown editor', description: 'Write with headings, lists, links, and tables. Import or export a Markdown file.' },
  { title: 'Draft management', description: 'Autosave your edits and preview your document in three reading themes.' },
  { title: 'Policy publishing', description: 'Publish a chosen draft as a separate version.', planned: true },
  { title: 'Public policy URLs', description: 'Share a stable reading address for a published policy.', planned: true },
]
const questions = [
  { question: 'What can I do in the workspace today?', answer: 'Create an app, add legal documents, edit private drafts, and preview or export your Markdown.' },
  { question: 'Who can see my draft?', answer: 'The signed-in owner can access the draft in the app workspace.' },
  { question: 'Can I share a public policy URL?', answer: 'Public publishing and shareable reading URLs are planned. You can export a Markdown copy of a draft today.' },
]
</script>

<template>
  <div class="site-width host-page">
    <SiteBreadcrumb :items="[{ label: 'Host' }]" />
    <section class="host-hero">
      <div class="hero-copy">
        <h1>Privacy policy hosting <em>for app developers.</em></h1>
        <p>Create, manage, and preview legal documents for your apps. Publishing to a shareable public URL is planned.</p>
        <NuxtLink to="/dashboard" class="site-button solid">Open your workspace <span aria-hidden="true">↗</span></NuxtLink>
      </div>
      <figure class="workspace-preview">
        <figcaption>Workspace preview <span>Private draft</span></figcaption>
        <div class="workspace-paper">
          <span class="feature-icon icon-file" aria-hidden="true" />
          <h2>Privacy Policy</h2>
          <p class="preview-code"><b>##</b> About this app</p>
          <p>A place to describe how your app handles information.</p>
          <p class="preview-code"><b>##</b> Your choices</p>
          <div class="preview-rule" /><div class="preview-rule narrow" />
        </div>
      </figure>
    </section>
    <section class="home-section">
      <h2 class="section-heading">Core features</h2>
      <div class="feature-list">
        <div v-for="feature in features" :key="feature.title">
          <h3>{{ feature.title }} <span v-if="feature.planned" class="status-tag">Coming soon</span></h3><p>{{ feature.description }}</p>
        </div>
      </div>
    </section>
    <section class="home-section">
      <h2 class="section-heading">How it works</h2>
      <ol class="steps-grid">
        <li><h3>Create an app</h3><p>Sign in to your dashboard and give your app a name.</p></li>
        <li><h3>Write a draft</h3><p>Choose a document type and start writing, or import a Markdown file.</p></li>
        <li><h3>Preview and export</h3><p>Check the reading layout and download a copy when you are ready.</p></li>
      </ol>
    </section>
    <section class="home-section faq">
      <h2 class="section-heading">Frequently asked questions</h2>
      <details v-for="item in questions" :key="item.question"><summary>{{ item.question }}</summary><p>{{ item.answer }}</p></details>
    </section>
    <section class="host-invitation">
      <div><h2>Start your first draft.</h2><p>Open an app workspace to create a private document.</p></div>
      <NuxtLink to="/dashboard" class="site-button">Go to dashboard <span aria-hidden="true">→</span></NuxtLink>
    </section>
  </div>
</template>
