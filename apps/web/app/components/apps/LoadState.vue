<script setup lang="ts">
defineProps<{ pending: boolean, error?: { statusCode?: number } | null }>()
defineEmits<{ retry: [] }>()
const route = useRoute()
</script>

<template>
  <div v-if="pending" role="status" class="panel motion-safe:animate-pulse"><span class="block h-4 w-36 rounded bg-line" /><span class="sr-only">Loading apps…</span></div>
  <div v-else class="panel space-y-4" role="alert">
    <p>{{ appErrorMessage(error) }}</p>
    <NuxtLink v-if="error?.statusCode === 401" :to="{ path: '/sign-in', query: { returnTo: route.fullPath } }" class="action">Sign in</NuxtLink>
    <NuxtLink v-else-if="error?.statusCode === 404" to="/dashboard" class="action">My Apps</NuxtLink>
    <button v-else class="action" @click="$emit('retry')">Try again</button>
  </div>
</template>
