<script setup lang="ts">
import type { ExploreAppSummary } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { explorePath } from '~/utils/explore'
const props = defineProps<{ app: ExploreAppSummary }>()
const type = computed(() => props.app.documentTypes[0])
</script>

<template>
  <NuxtLink v-if="type" :to="explorePath(app.slug, type)" class="folio" :aria-label="`Read the ${documentNames[type]} for ${app.name}`">
    <div class="folio-caption"><span class="caption-dot" /> {{ app.isExample ? 'Sample document' : 'Featured document' }}</div>
    <div class="folder" aria-hidden="true">
      <div class="folder-back" />
      <div class="folder-sheet back-sheet" />
      <div class="folder-sheet front-sheet">
        <div class="sheet-identity"><ExploreAppIcon :app="app" /><span>{{ app.name }}</span></div>
        <strong>{{ documentNames[type] }}</strong>
        <div class="sheet-rule" /><div class="sheet-rule short" />
      </div>
      <div class="folder-front"><span class="folder-label">{{ app.category || 'Explore' }}</span><span class="folder-bars" /></div>
    </div>
    <span class="folio-open" aria-hidden="true">↗</span>
  </NuxtLink>
</template>

<style scoped>
.folio { align-self: stretch; display: block; isolation: isolate; position: relative; overflow: hidden; min-width: 0; min-height: 330px; background-color: var(--folio-bg); background-image: radial-gradient(var(--folio-dot) .72px, transparent .85px); background-size: 8px 8px; border: 1px solid var(--site-line); border-radius: 12px; }
.folio-caption { position: absolute; top: 20px; left: 22px; display: flex; align-items: center; gap: 8px; font: 500 11px/1.2 var(--site-mono); color: var(--folio-ink); }
.caption-dot { width: 7px; height: 7px; border: 1px solid; border-radius: 50%; }
.folder { position: absolute; width: min(66%, 285px); aspect-ratio: 1.28; top: 55%; left: 50%; transform: translate(-50%, -50%) rotate(-8deg); color: #29392d; }
.folder-back, .folder-front, .folder-sheet { position: absolute; border-radius: 5px; }
.folder-back { inset: 12% 0 0; background: #879982; border: 1px solid #6b7e68; box-shadow: 4px 10px 12px #2f3b2b20; }
.folder-back::before { content: ''; position: absolute; left: -1px; top: -14px; width: 42%; height: 19px; background: inherit; border: 1px solid #6b7e68; border-bottom: 0; border-radius: 6px 10px 0 0; transform: skewX(16deg); transform-origin: left bottom; }
.folder-sheet { width: 83%; height: 92%; border: 1px solid #a9ab99; background: #efeee4; }
.back-sheet { top: 0; left: 11%; transform: rotate(8deg); }
.front-sheet { top: -4%; left: 7%; transform: rotate(4deg); background: #faf9ef; padding: 8%; box-shadow: 0 2px 6px #2f3b2b18; }
.sheet-identity { display: flex; gap: 7px; align-items: center; font: 550 10px/1 var(--site-sans); }
.sheet-identity .app-icon { --size: 22px; }
.front-sheet strong { display: block; font: 490 clamp(1.2rem, 2.4vw, 1.85rem)/1.2 Georgia, serif; letter-spacing: -.055em; margin: 12% 0 7%; }
.sheet-rule { height: 2px; width: 89%; background: #d0d0be; margin-top: 6px; }
.sheet-rule.short { width: 65%; }
.folder-front { inset: 55% -2% 0 -2%; background: #b9c6a6; border: 1px solid #8c9b7e; border-top-color: #91a080; transform: skewX(-4deg); box-shadow: inset 0 2px #e4ead755, 1px 3px 3px #39483317; display: flex; align-items: end; justify-content: space-between; padding: 0 7% 6%; }
.folder-label { font: 600 9px var(--site-mono); letter-spacing: .1em; text-transform: uppercase; border: 1px solid #7b8e72; border-radius: 2px; padding: 3px 7px; }
.folder-bars { width: 30px; height: 12px; background: repeating-linear-gradient(90deg,#5d7358 0 1px,transparent 1px 3px,#5d7358 3px 5px,transparent 5px 7px); }
.folio-open { position: absolute; right: 15px; bottom: 15px; width: 29px; height: 29px; display: grid; place-items: center; border: 1px solid var(--folio-dot); color: var(--folio-ink); border-radius: 50%; }
.folio:hover .folio-open { background: var(--site-surface); }
@media (max-width: 760px) { .folio { min-height: 270px; } .folder { width: min(62%, 230px); } }
</style>
