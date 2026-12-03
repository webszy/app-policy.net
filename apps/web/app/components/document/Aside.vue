<script setup lang="ts">
defineProps<{ label: string, id: string }>()
const expanded = ref(false)
function follow(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('a')) expanded.value = false
}
</script>

<template>
  <aside class="reader-aside">
    <button class="aside-toggle" type="button" :aria-controls="id" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ label }} <span aria-hidden="true">{{ expanded ? '−' : '+' }}</span>
    </button>
    <nav :id="id" :class="{ expanded }" :aria-label="label" @click="follow">
      <p class="aside-heading">{{ label }}</p>
      <slot />
    </nav>
  </aside>
</template>
