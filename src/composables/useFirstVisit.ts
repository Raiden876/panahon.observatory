import { ref, onMounted } from 'vue'

/**
 * Tracks whether a one-off UI affordance has been seen before, persisted in
 * localStorage. Used for first-visit coach marks/tutorials.
 *
 * SSR-safe: does not touch localStorage until mounted. If storage is
 * unavailable (private mode, SSR), it defaults to "not first visit" so the
 * coach mark is skipped rather than shown every time.
 */
export const useFirstVisit = (key: string) => {
  const storageKey = `panahon:${key}`
  const isFirstVisit = ref(false)
  let available = false

  const markSeen = () => {
    isFirstVisit.value = false
    if (!available) return
    try {
      localStorage.setItem(storageKey, '1')
    } catch {
      /* ignore storage errors */
    }
  }

  onMounted(() => {
    try {
      available = true
      if (!localStorage.getItem(storageKey)) isFirstVisit.value = true
    } catch {
      available = false
    }
  })

  return { isFirstVisit, markSeen }
}
