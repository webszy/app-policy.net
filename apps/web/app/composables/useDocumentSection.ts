import type { DocumentHeading } from '~~/shared/utils/markdown'

export function useDocumentSection(headings: DocumentHeading[], article: Readonly<Ref<HTMLElement | null>>) {
  const active = ref(headings[0]?.id)
  let offsets: number[] = []
  let inset = 0
  let frame = 0
  let observer: ResizeObserver | undefined

  function update() {
    frame = 0
    let low = 0
    let high = offsets.length
    const top = window.scrollY + inset + 2
    while (low < high) {
      const mid = (low + high) >>> 1
      if (offsets[mid]! <= top) low = mid + 1
      else high = mid
    }
    const bottom = Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight
    active.value = headings[bottom ? headings.length - 1 : Math.max(0, low - 1)]?.id
  }
  function scroll() { if (!frame) frame = requestAnimationFrame(update) }
  onMounted(() => {
    if (!headings.length || !article.value) return
    const elements = headings.map(h => document.getElementById(h.id)!)
    function measure() {
      offsets = elements.map(el => el.getBoundingClientRect().top + window.scrollY)
      inset = parseFloat(getComputedStyle(elements[0]!).scrollMarginTop) || 0
      scroll()
    }
    observer = new ResizeObserver(measure)
    observer.observe(article.value)
    measure()
    window.addEventListener('scroll', scroll, { passive: true })
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    window.removeEventListener('scroll', scroll)
    cancelAnimationFrame(frame)
  })
  return active
}
