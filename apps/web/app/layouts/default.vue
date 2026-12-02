<script setup lang="ts">
const configured = useRuntimeConfig().public.clerkConfigured
</script>

<template>
  <div class="mx-auto min-h-svh max-w-5xl px-6 sm:px-10">
    <header class="flex items-center justify-between border-b border-line py-6">
      <NuxtLink to="/" class="inline-flex items-center gap-2.5 font-semibold tracking-tight">
        <span aria-hidden="true" class="brand-mark" />
        app-policy
      </NuxtLink>
      <nav aria-label="Main navigation" class="flex items-center gap-5">
        <NuxtLink to="/dashboard" class="text-sm underline-offset-4 hover:underline aria-[current=page]:underline">
          Dashboard
        </NuxtLink>
        <AuthAccount v-if="configured" />
      </nav>
    </header>
    <main class="py-20 sm:py-32">
      <slot />
    </main>
  </div>
</template>
