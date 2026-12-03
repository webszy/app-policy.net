<script setup lang="ts">
import { useAuth } from '@clerk/nuxt/composables'

const configured = useRuntimeConfig().public.clerkConfigured
const auth = configured ? useAuth() : null
const signedIn = computed(() => Boolean(auth?.userId.value))
const route = useRoute()
const menuOpen = ref(false)
const menuButton = useTemplateRef('menuButton')
const links = [{ label: 'Explore', path: '/explore' }, { label: 'Clauses' }, { label: 'Analyze' }, { label: 'Host', path: '/host' }]
watch(() => route.fullPath, () => { menuOpen.value = false })
function closeMenu() {
  if (!menuOpen.value) return
  menuOpen.value = false
  menuButton.value?.focus()
}
</script>

<template>
  <header class="site-header public-design" @keydown.esc="closeMenu">
    <div class="design-width header-row">
      <SiteBrand />
      <button ref="menuButton" type="button" class="menu-toggle" aria-controls="site-nav" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <span aria-hidden="true" class="menu-lines" /><span class="sr-only">{{ menuOpen ? 'Close menu' : 'Open menu' }}</span>
      </button>
      <nav id="site-nav" class="site-nav" :class="{ 'menu-open': menuOpen }" aria-label="Main navigation">
        <template v-for="link in links" :key="link.label">
          <NuxtLink v-if="link.path" :to="link.path" class="nav-link" :aria-current="route.path === link.path ? 'page' : route.path.startsWith(link.path + '/') ? 'location' : undefined">{{ link.label }}</NuxtLink>
          <span v-else class="nav-link nav-planned" title="Coming soon">{{ link.label }}<small>Coming soon</small></span>
        </template>
        <NuxtLink v-if="!signedIn" to="/sign-in" class="nav-link mobile-sign-in">Sign in</NuxtLink>
      </nav>
      <div class="header-actions">
        <NuxtLink v-if="!signedIn" to="/sign-in" class="nav-link desktop-sign-in">Sign in</NuxtLink>
        <NuxtLink to="/dashboard" class="site-button solid header-action">{{ signedIn ? 'Dashboard' : 'Get started' }} <span aria-hidden="true">→</span></NuxtLink>
        <AuthAccount v-if="configured" />
      </div>
    </div>
  </header>
</template>
