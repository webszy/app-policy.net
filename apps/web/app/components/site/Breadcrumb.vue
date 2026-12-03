<script setup lang="ts">
defineProps<{ items: { label: string, to?: string }[] }>()
</script>

<template>
  <nav aria-label="Breadcrumb" :class="items.length ? 'crumbs' : 'sr-only'">
    <ol>
      <li><NuxtLink v-if="items.length" to="/">Home</NuxtLink><span v-else aria-current="page">Home</span></li>
      <li v-for="item in items" :key="item.label">
        <span class="crumb-separator" aria-hidden="true">/</span>
        <NuxtLink v-if="item.to" :to="item.to">{{ item.label }}</NuxtLink>
        <span v-else aria-current="page">{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>
