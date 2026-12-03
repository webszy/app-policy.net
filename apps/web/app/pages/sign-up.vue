<script setup lang="ts">
definePageMeta({ layout: 'public' })
usePublicSeo('Create an Account | app-policy', 'Create an account for a private app workspace.')
</script>

<template>
  <div class="site-width auth-page">
    <SiteBreadcrumb :items="[{ label: 'Create an account' }]" />
    <AuthPanel mode="sign-up" />
  </div>
</template>
