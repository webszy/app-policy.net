<script setup lang="ts">
definePageMeta({ layout: 'public' })
usePublicSeo('Sign in | app-policy', 'Sign in to your private app workspace.')
</script>

<template>
  <div class="site-width auth-page">
    <SiteBreadcrumb :items="[{ label: 'Sign in' }]" />
    <AuthPanel mode="sign-in" />
  </div>
</template>
