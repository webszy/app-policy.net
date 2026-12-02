<script setup lang="ts">
import { SignIn, SignUp } from '@clerk/nuxt/components'
import { dashboardTarget } from '~~/shared/utils/dashboard-target'

defineProps<{ mode: 'sign-in' | 'sign-up' }>()
const route = useRoute()
const destination = computed(() => dashboardTarget(route.query.returnTo))
const signInUrl = computed(() => `/sign-in?${new URLSearchParams({ returnTo: destination.value })}`)
const signUpUrl = computed(() => `/sign-up?${new URLSearchParams({ returnTo: destination.value })}`)
const configured = useRuntimeConfig().public.clerkConfigured
</script>

<template>
  <section>
    <h1 class="mb-8 font-serif text-4xl">{{ mode === 'sign-in' ? 'Sign in' : 'Create an account' }}</h1>
    <p v-if="!configured" role="status">Account access is currently unavailable.</p>
    <ClientOnly v-else>
      <SignIn v-if="mode === 'sign-in'" routing="hash" :sign-up-url="signUpUrl" :force-redirect-url="destination" :sign-up-force-redirect-url="destination" />
      <SignUp v-else routing="hash" :sign-in-url="signInUrl" :force-redirect-url="destination" :sign-in-force-redirect-url="destination" />
    </ClientOnly>
  </section>
</template>
