<script setup lang="ts">
import type { ExploreFacet, ExploreFacetGroup, ExploreFilters } from '~/types/explore'
const props = defineProps<{ groups: ExploreFacetGroup[], values: ExploreFilters, size: number }>()
defineEmits<{ change: [key: ExploreFacet, value: string], reset: [] }>()
const expanded = ref(false)
function categories(group: ExploreFacetGroup) {
  return expanded.value ? group.options : group.options.filter((option, index) => index < 6 || option.value === props.values.category)
}
</script>

<template>
  <div class="directory-filters">
    <template v-for="group in groups" :key="group.key">
      <fieldset v-if="group.key === 'category'" class="category-options">
        <legend>{{ group.label }}</legend>
        <button type="button" :aria-pressed="!values.category" @click="$emit('change', 'category', '')">All apps <span>{{ size }}</span></button>
        <button v-for="option in categories(group)" :key="option.value" type="button" :aria-pressed="values.category === option.value" @click="$emit('change', 'category', option.value)">{{ option.label }} <span>{{ option.count }}</span></button>
        <button v-if="group.options.length > 6" class="show-categories" type="button" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? 'Show less' : 'Show more' }} <span aria-hidden="true">{{ expanded ? '−' : '+' }}</span></button>
      </fieldset>
      <label v-else class="filter-select"><span>{{ group.label }}</span><select :aria-label="group.label" :value="values[group.key] || ''" :title="group.key === 'region' ? 'App storefront region' : undefined" @change="$emit('change', group.key, ($event.target as HTMLSelectElement).value)">
        <option value="" :selected="!values[group.key]">{{ group.all }}</option>
        <option v-for="option in group.options" :key="option.value" :value="option.value" :selected="values[group.key] === option.value">{{ option.label }}</option>
      </select></label>
    </template>
    <button type="button" class="reset-filters" :disabled="!groups.some(group => values[group.key])" @click="$emit('reset')">Reset filters</button>
  </div>
</template>
