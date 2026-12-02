<script setup lang="ts">
useHead({ title: 'app-policy' })
</script>

<template>
  <section class="max-w-2xl">
    <h1 class="font-serif text-5xl leading-tight tracking-tight sm:text-7xl">
      A home for your app’s legal documents.
    </h1>
    <p class="mt-6 max-w-lg text-lg leading-relaxed text-muted">
      Publish your privacy policy at a stable address you can keep through every app update.
    </p>
    <NuxtLink to="/dashboard" class="mt-9 inline-flex rounded-md bg-accent px-5 py-3 font-medium text-on-accent hover:opacity-90">
      Get Started
    </NuxtLink>
  </section>
</template>
