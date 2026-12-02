<script setup lang="ts">
import type { ManagedApp } from '~~/shared/types/app'
import { appInput } from '~~/shared/schemas/app'

const props = defineProps<{ mode: 'create' | 'rename' | 'delete', app?: ManagedApp }>()
const emit = defineEmits<{ close: [], saved: [app?: ManagedApp], stale: [] }>()
const dialog = useTemplateRef('dialog')
const name = ref(props.mode === 'rename' ? props.app?.name ?? '' : '')
const deleting = props.mode === 'delete'
const title = { create: 'Create App', rename: 'Rename App', delete: 'Delete App?' }[props.mode]
const pending = ref(false)
const message = ref('')
const valid = computed(() => deleting ? name.value === props.app?.name : appInput.safeParse({ name: name.value }).success)
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())

async function submit() {
  if (pending.value || !valid.value) return
  pending.value = true
  message.value = ''
  try {
    const url = props.mode === 'create' ? '/api/apps' : `/api/apps/${props.app!.id}`
    if (deleting) {
      await $fetch(url, { method: 'DELETE', retry: 0 })
      emit('saved')
    }
    else {
      const app = await $fetch<ManagedApp>(url, { method: props.mode === 'create' ? 'POST' : 'PATCH', body: { name: name.value.trim() }, retry: 0 })
      emit('saved', app)
    }
  }
  catch (error) {
    message.value = appErrorMessage(error)
    emit('stale')
  }
  finally { pending.value = false }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="app-dialog-title" class="app-dialog" @cancel.prevent="!pending && emit('close')">
    <form @submit.prevent="submit">
      <h2 id="app-dialog-title" class="font-serif text-3xl">{{ title }}</h2>
      <p v-if="deleting" class="mt-3 text-muted">This will permanently delete this app. This action cannot be undone.</p>
      <label for="app-name" class="mt-6 block text-sm font-medium">
        <template v-if="deleting">Enter <strong class="break-all">{{ app?.name }}</strong> to confirm</template>
        <template v-else>App Name</template>
      </label>
      <input id="app-name" v-model="name" autofocus required autocomplete="off" :disabled="pending" class="mt-2 w-full rounded-md border border-line bg-paper px-3 py-2">
      <p v-if="name && !valid" class="mt-2 text-sm" role="status">{{ deleting ? 'The name must match exactly.' : 'Enter a name between 1 and 100 characters.' }}</p>
      <p v-if="message" role="alert" class="mt-3">{{ message }}</p>
      <div class="mt-8 flex justify-end gap-2">
        <button type="button" class="action" :disabled="pending" @click="emit('close')">Cancel</button>
        <button class="action" :class="deleting ? 'danger-action' : 'primary-action'" :disabled="!valid || pending">
          {{ pending ? 'Saving…' : deleting ? 'Delete App' : mode === 'rename' ? 'Save Changes' : 'Create App' }}
        </button>
      </div>
    </form>
  </dialog>
</template>
