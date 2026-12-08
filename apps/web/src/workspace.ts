import { readDocument, serializeDocument, type Document } from '@opencalque/core'
import { loadDocument, useStore } from './store'

/**
 * The drawing this browser last had open, kept in local storage so that a refresh does not take
 * it, nor the components imported into it, away. Only the latest is kept; saving a file still
 * writes the file itself.
 */
const KEY = 'opencalque.workspace'

interface Kept {
  at: number
  doc: string
}

let ready = false
let timer: ReturnType<typeof setTimeout> | undefined

function save(doc: Document): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), doc: serializeDocument(doc) } satisfies Kept))
  } catch {
    // A drawing too large for the browser's storage is left to the file it is saved in.
  }
}

/** Takes the drawing kept from the last visit, if there is one, and keeps this one from now on. */
export function startWorkspace(): () => void {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const kept = JSON.parse(raw) as Kept
      const { doc } = readDocument(JSON.parse(kept.doc))
      loadDocument(doc, null)
      useStore.setState({ saved: doc })
    }
  } catch {
    localStorage.removeItem(KEY)
  }
  ready = true
  const stop = useStore.subscribe((state, before) => {
    if (!ready || state.doc === before.doc || state.base || state.editingText) return
    clearTimeout(timer)
    timer = setTimeout(() => save(state.doc), 400)
  })
  return () => {
    clearTimeout(timer)
    stop()
  }
}
