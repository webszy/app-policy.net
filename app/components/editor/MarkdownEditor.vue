<script setup lang="ts">
import type { MarkdownEditorEvents, MarkdownEditorExpose, MarkdownEditorProps } from './types'
import Implementation from './implementations/MilkdownCrepeEditor.client.vue'

const props = defineProps<MarkdownEditorProps>()
const emit = defineEmits<MarkdownEditorEvents>()
const implementation = useTemplateRef<MarkdownEditorExpose>('implementation')
const source = ref(props.modelValue)
watch(() => props.modelValue, value => { source.value = value })
defineExpose<MarkdownEditorExpose>({
  focus: () => implementation.value?.focus(),
  getMarkdown: () => implementation.value?.getMarkdown() ?? source.value,
  setMarkdown(value) { source.value = value; implementation.value?.setMarkdown(value) },
})
</script>

<template>
  <div>
    <ClientOnly>
      <Implementation ref="implementation" :model-value="source" :readonly="readonly" :placeholder="placeholder" @update:model-value="emit('update:modelValue', $event)" @ready="emit('ready')" @focus="emit('focus')" @blur="emit('blur')" @error="emit('error', $event)" />
    </ClientOnly>
  </div>
</template>
