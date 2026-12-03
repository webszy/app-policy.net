<script setup lang="ts">
defineProps<{ title: string, intro: string }>()
</script>

<template>
  <div class="site-width info-page">
    <SiteBreadcrumb :items="[{ label: title }]" />
    <section class="page-heading"><h1>{{ title }}</h1><p>{{ intro }}</p></section>
    <div class="info-copy"><slot /></div>
  </div>
</template>
