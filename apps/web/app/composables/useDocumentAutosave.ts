import type { Draft } from '~~/shared/schemas/document'
import { byteLength, draftByteLimit } from '~~/shared/schemas/document'

type SaveStatus = 'Saved' | 'Unsaved' | 'Saving' | 'Save Failed' | 'Offline' | 'Conflict'
export function useDocumentAutosave(initial: Draft, send: (body: Pick<Draft, 'revision' | 'content'>) => Promise<Omit<Draft, 'content'>>) {
  const content = ref(initial.content)
  const persisted = ref(initial.content)
  const revision = ref(initial.revision)
  const status = ref<SaveStatus>('Saved')
  const online = ref(true)
  const pending = ref(false)
  const dirty = computed(() => content.value !== persisted.value || pending.value)
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false

  function schedule() {
    clearTimeout(timer)
    if (closed || status.value === 'Conflict' || pending.value) return
    if (content.value === persisted.value) { status.value = 'Saved'; return }
    if (!online.value) { status.value = 'Offline'; return }
    status.value = 'Unsaved'
    timer = setTimeout(save, 1000)
  }
  async function save() {
    clearTimeout(timer)
    if (!dirty.value || closed || pending.value || !online.value || status.value === 'Conflict') return
    const snapshot = content.value
    if (byteLength(snapshot) > draftByteLimit) { status.value = 'Save Failed'; return }
    pending.value = true
    status.value = 'Saving'
    try {
      const saved = await send({ content: snapshot, revision: revision.value })
      revision.value = saved.revision
      persisted.value = snapshot
    }
    catch (error) {
      const failure = error as { data?: { error?: string } }
      status.value = failure.data?.error === 'REVISION_CONFLICT' ? 'Conflict' : online.value ? 'Save Failed' : 'Offline'
      return
    }
    finally { pending.value = false }
    schedule()
  }
  function connection() {
    online.value = navigator.onLine
    schedule()
  }
  watch(content, schedule, { flush: 'sync' })
  onMounted(() => {
    connection()
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
  })
  onScopeDispose(() => {
    closed = true
    clearTimeout(timer)
    if (import.meta.client) {
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
    }
  })
  return { content, status, dirty, save }
}
