<script setup lang="ts">
const props = defineProps<{ title: string, desktopQuery: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef('dialog')
const titleId = useId()
let wide: MediaQueryList
function resize() { if (wide.matches) emit('close') }
onMounted(() => {
  dialog.value?.showModal()
  wide = matchMedia(props.desktopQuery)
  wide.addEventListener('change', resize)
  resize()
})
onBeforeUnmount(() => { wide?.removeEventListener('change', resize); dialog.value?.close() })
</script>

<template>
  <dialog ref="dialog" class="site-sheet" :aria-labelledby="titleId" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <header><h2 :id="titleId">{{ title }}</h2><button autofocus type="button" :aria-label="`Close ${title.toLowerCase()}`" @click="$emit('close')">×</button></header>
    <div class="sheet-scroll"><slot /></div>
    <footer v-if="$slots.footer"><slot name="footer" /></footer>
  </dialog>
</template>

<style>
.site-sheet { position: fixed; inset: auto 0 0; margin: 0 auto; width: min(100%, 560px); max-width: 100vw; max-height: 88dvh; border: 1px solid var(--color-line); border-radius: 16px 16px 0 0; background: var(--color-paper); color: var(--color-ink); }
.site-sheet[open] { display: flex; flex-direction: column; }
.site-sheet::backdrop { background: rgb(0 0 0 / .4); }
html:has(.site-sheet[open]) { overflow: hidden; }
.site-sheet header, .site-sheet footer { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; }
.site-sheet header { border-bottom: 1px solid var(--color-line); }
.site-sheet header h2 { font-size: 22px; font-weight: 550; letter-spacing: -.035em; }
.site-sheet header button { width: 44px; height: 44px; font-size: 24px; }
.site-sheet .sheet-scroll { padding: 18px 20px; overflow-y: auto; overscroll-behavior: contain; }
.site-sheet footer { padding-bottom: max(14px, env(safe-area-inset-bottom)); border-top: 1px solid var(--color-line); }
.site-sheet footer button { width: 100%; }
</style>
