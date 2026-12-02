<script setup lang="ts">
import { UserButton } from '@clerk/nuxt/components'
import { useAuth } from '@clerk/nuxt/composables'

const { isLoaded, userId, sessionId } = useAuth()
let previous: string | null | undefined
watchEffect(() => {
  if (!isLoaded.value) return
  const current = sessionId.value ?? null
  if (previous && previous !== current) {
    clearNuxtData()
    // Discard the entire previous session's in-memory state, including page refs.
    window.location.replace(current ? '/dashboard' : '/')
  }
  previous = current
})
</script>

<template>
  <UserButton v-if="userId" />
</template>
