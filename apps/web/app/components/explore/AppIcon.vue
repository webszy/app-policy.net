<script setup lang="ts">
import type { ExploreAppSummary } from '~/types/explore'
import { publicWebUrl } from '~/utils/explore'
const props = defineProps<{ app: ExploreAppSummary }>()
const url = computed(() => publicWebUrl(props.app.iconUrl))
const failedUrl = ref<string>()
</script>

<template>
  <span aria-hidden="true" class="app-icon" :data-mark="app.icon">
    <img v-if="url && url !== failedUrl" :src="url" alt="" width="48" height="48" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="failedUrl = url">
    <template v-else-if="app.icon"><i /><i /><i /></template>
    <template v-else>{{ app.name.slice(0, 1) }}</template>
  </span>
</template>

<style scoped>
.app-icon { display: inline-grid; position: relative; flex: none; width: var(--size, 3rem); height: var(--size, 3rem); overflow: hidden; place-items: center; border-radius: 23%; color: #fbf7e8; background: #506858; }
img { width: 100%; height: 100%; object-fit: cover; }
i { position: absolute; display: block; }
[data-mark=fold] { background: #315747; }
[data-mark=fold] i { height: 41%; width: 16%; background: #e8edc6; transform: skewY(-27deg); left: 25%; }
[data-mark=fold] i:nth-child(2) { left: 41%; transform: skewY(27deg); background: #a0b996; }
[data-mark=fold] i:nth-child(3) { left: 57%; }
[data-mark=meter] { background: #ded2b7; color: #4b4032; }
[data-mark=meter] i { background: currentColor; width: 9%; height: 27%; border-radius: 1rem; left: 29%; transform: rotate(18deg); }
[data-mark=meter] i:nth-child(2) { height: 52%; left: 46%; }
[data-mark=meter] i:nth-child(3) { height: 36%; left: 63%; }
[data-mark=leaf] { background: #c6d1bb; color: #354534; }
[data-mark=leaf] i { width: 43%; height: 23%; background: currentColor; border-radius: 0 80% 0 80%; transform: rotate(32deg) translate(-14%, 38%); }
[data-mark=leaf] i:nth-child(2) { transform: scaleX(-1) rotate(36deg) translate(-26%, -40%); }
[data-mark=leaf] i:nth-child(3) { height: 39%; width: 4%; transform: translate(4%, 24%); border-radius: 0; }
[data-mark=orbit] { background: #d3cbdd; color: #50475e; }
[data-mark=orbit] i { width: 62%; height: 30%; border: 2px solid; border-radius: 50%; transform: rotate(-45deg); }
[data-mark=orbit] i:nth-child(2) { transform: rotate(45deg); }
[data-mark=orbit] i:nth-child(3) { width: 12%; height: 12%; background: currentColor; }
[data-mark=grid] { background: #434b55; }
[data-mark=grid] i { height: 53%; width: 33%; border-inline: 2px solid; transform: skew(-13deg); }
[data-mark=grid] i:nth-child(2) { transform: rotate(90deg) skew(-13deg); }
[data-mark=grid] i:nth-child(3) { display: none; }
[data-mark=wave] { background: #c1d7d6; color: #355656; }
[data-mark=wave] i { width: 50%; height: 18%; border-bottom: 3px solid; border-radius: 0 0 50% 50%; transform: rotate(-12deg); }
[data-mark=wave] i:first-child { margin-top: -28%; }
[data-mark=wave] i:last-child { margin-top: 28%; }
[data-mark=arch] { background: #e1c8b8; color: #67493c; }
[data-mark=arch] i { height: 53%; width: 46%; border: 2px solid; border-bottom: 0; border-radius: 50% 50% 0 0; }
[data-mark=arch] i:nth-child(2) { width: 25%; height: 37%; bottom: 23%; }
[data-mark=arch] i:nth-child(3) { display: none; }
[data-mark=stack] { background: #575d45; }
[data-mark=stack] i { width: 45%; height: 8%; background: currentColor; transform: skew(-28deg); }
[data-mark=stack] i:first-child { margin: -27% 0 0 10%; }
[data-mark=stack] i:last-child { margin: 27% 10% 0 0; }
</style>
