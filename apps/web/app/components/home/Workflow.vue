<script setup lang="ts">
const steps = [
  { name: 'Explore', detail: 'Discover how other apps document their privacy practices.' },
  { name: 'Understand', detail: 'Identify relevant clauses and data practices.', status: 'Clause tools planned' },
  { name: 'Create', detail: "Prepare legal documents based on your app’s actual functionality." },
  { name: 'Publish', detail: 'Host your documents at a shareable public URL.', status: 'Coming soon' },
]
</script>

<template>
  <section class="landing-section"><div class="design-width"><p class="section-kicker">How it works</p><h2>From app idea to published policy.</h2>
    <ol class="workflow-list"><li v-for="(step, index) in steps" :key="step.name"><span class="step-number" aria-hidden="true">0{{ index + 1 }}</span><h3>{{ step.name }}</h3><p>{{ step.detail }}</p><small v-if="step.status" class="demo-label">{{ step.status }}</small></li></ol>
  </div></section>
</template>
