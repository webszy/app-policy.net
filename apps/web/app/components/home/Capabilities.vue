<script setup lang="ts">
const capabilities = [
  { name: 'Explore', description: 'Discover real-world privacy policies and terms of service.', path: '/explore', label: 'Document library', lines: ['Privacy Policy', 'Terms of Service'], mark: 'file' },
  { name: 'Clauses', description: 'Find and understand individual legal clauses.', label: 'Clause topics', lines: ['Storage and sharing', 'User choices'], mark: 'stack' },
  { name: 'Analyze', description: "Understand your app’s data practices before drafting a policy.", label: 'App data practices', lines: ['Information collected', 'Purpose of use'], mark: 'scan' },
  { name: 'Host', description: 'Create, manage, and preview legal documents for your apps.', path: '/host', label: 'Private workspace', lines: ['Markdown draft', 'Document preview'], mark: 'file' },
]
</script>

<template>
  <section class="landing-section capabilities"><div class="design-width">
    <p class="section-kicker">Product capabilities</p><h2>A workspace for app policies.</h2>
    <div class="feature-panels"><article v-for="item in capabilities" :key="item.name">
      <div class="feature-specimen"><p class="pane-label">{{ item.label }}</p><div v-for="line in item.lines" :key="line"><span :class="['feature-icon', `icon-${item.mark}`]" aria-hidden="true" />{{ line }}</div></div>
      <div class="feature-title"><h3><NuxtLink v-if="item.path" :to="item.path">{{ item.name }} <span aria-hidden="true">↗</span></NuxtLink><template v-else>{{ item.name }}</template></h3><small v-if="!item.path" class="demo-label">Coming soon</small></div>
      <p>{{ item.description }}</p>
    </article></div>
  </div></section>
</template>
