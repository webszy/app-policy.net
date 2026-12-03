<script setup lang="ts">
import { categories } from '~/data/categories'

definePageMeta({ layout: 'public', key: route => route.path })
const slug = useRoute().params.slug
const category = categories.find(item => item.slug === slug)
if (!category) throw createError({ statusCode: 404, statusMessage: 'Category not found', fatal: true })
usePublicSeo(`${category.name} App Privacy Policies | app-policy`, category.description, { noindex: true })
</script>

<template><ExploreDirectory :category="category" /></template>
