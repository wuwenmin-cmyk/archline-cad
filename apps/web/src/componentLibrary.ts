import { applyOps, componentsOf, importComponents, readDocument, serializeDocument, type Document, type Op } from '@opencalque/core'
import { loadDocument, useStore } from './store'
import { readLibrary, writeLibrary } from './libraryStore'

/**
 * The components the browser keeps for every drawing, apart from any one drawing: furniture and
 * symbols imported once stay in the Components panel when a new drawing is made.
 *
 * localStorage is read first, as it always has been, and IndexedDB is the larger copy: a library
 * with imported line drawings outgrows localStorage, and a failed write there must not lose it.
 */
const KEY = 'opencalque.component-library'
const SAVED_KEY = 'opencalque.component-library.saved'
let timer: ReturnType<typeof setTimeout> | undefined
let ready = false
let hydrated = false
let pending: Document | null = null
let memory: Document | null = null

function parse(raw: string): Document | null {
  try {
    return readDocument(JSON.parse(raw)).doc
  } catch {
    return null
  }
}

function localTime(): number {
  const value = Number(localStorage.getItem(SAVED_KEY))
  return Number.isFinite(value) ? value : 0
}

function kept(): Document | null {
  if (memory) return memory
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = parse(raw)
    if (!parsed) {
      localStorage.removeItem(KEY)
      return null
    }
    memory = parsed
    return parsed
  } catch {
    return null
  }
}

/**
 * The drawing's components together with any the library already has and this drawing lacks.
 * Saving only what the drawing holds is what lost components when an empty or older drawing was
 * opened over the library; the library keeps them, and new drawings still take the whole of it.
 */
/** A frame is kept under its plain name; the numbered and -A3 copies are leftovers, not library components. */
const isFrameVariant = (component: { name?: string }) => /图框/.test(component.name ?? '') && (component.name ?? '').trim() !== '图框'

function withLibrary(doc: Document): Document {
  const source = kept()
  if (!source) return doc
  const missing = componentsOf(source)
    .filter((component) => !component.sheet && !isFrameVariant(component) && !doc.nodes[component.id])
    .map((component) => component.id)
  if (missing.length === 0) return doc
  try {
    return importComponents(doc, source, missing).doc
  } catch {
    return doc
  }
}

/** Writes the components of `doc` to the library at once, in both stores. */
export function rememberComponents(doc: Document = useStore.getState().doc): void {
  // Until the IndexedDB copy has been read, the drawing in hand may be an empty or older one:
  // saving it now would replace the library with less. It is saved once the reading ends.
  if (!hydrated) {
    pending = doc
    return
  }
  const merged = withLibrary(doc)
  const variants = componentsOf(merged).filter(isFrameVariant).map((component) => component.id)
  const library = variants.length > 0 ? applyOps(merged, variants.map((id): Op => ({ op: 'remove_node', id }))) : merged
  memory = library
  const text = serializeDocument(library)
  const updated = Date.now()
  try {
    localStorage.setItem(KEY, text)
    localStorage.setItem(SAVED_KEY, String(updated))
  } catch {
    // Too large for localStorage: IndexedDB still takes it.
  }
  void writeLibrary(text, updated).catch(() => {
    // The drawing's own file still holds them when neither store can take the library.
  })
}

/** The operations that put the library's components, with what they hold, into `doc`. */
export function libraryOps(doc: Document): Op[] {
  const source = kept()
  if (!source) return []
  const ids = componentsOf(source)
    .filter((component) => !component.sheet && !isFrameVariant(component))
    .map((component) => component.id)
  if (ids.length === 0) return []
  return importComponents(doc, source, ids).ops
}

/** A blank drawing with the library's components in it, for a new drawing. */
export function withComponents(doc: Document): Document {
  const ops = libraryOps(doc)
  return ops.length > 0 ? applyOps(doc, ops) : doc
}

/**
 * Reads the IndexedDB copy when it is newer than localStorage (or when localStorage has nothing),
 * puts it back into localStorage where it fits, and adds any component the open drawing lacks.
 */
async function hydrate(): Promise<void> {
  try {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(KEY)
    } catch {
      raw = null
    }
    // A library kept by an older version has no save time: it is what the person sees, so it is
    // taken as it is and becomes the IndexedDB copy, rather than being replaced by an older one.
    if (raw && localTime() === 0) {
      memory = parse(raw)
      void writeLibrary(raw, Date.now())
      installLibrary()
      return
    }
    const stored = await readLibrary()
    if (!stored) {
      // First run with this copy: seed it from the library localStorage already holds.
      memory = raw ? parse(raw) : null
      if (raw) void writeLibrary(raw, localTime() || Date.now())
      return
    }
    if (stored.updated >= localTime()) {
      const parsed = parse(stored.text)
      if (parsed) {
        memory = parsed
        try {
          localStorage.setItem(KEY, stored.text)
          localStorage.setItem(SAVED_KEY, String(stored.updated))
        } catch {
          // IndexedDB keeps it; localStorage simply cannot hold this one.
        }
        installLibrary()
      }
    } else {
      memory = raw ? parse(raw) : null
    }
  } catch {
    // localStorage remains the library when IndexedDB cannot be read.
  } finally {
    // Only now may the drawing in hand be written over the library: what was pending is merged
    // with the copy just read, not put in its place.
    hydrated = true
    if (pending) {
      const doc = pending
      pending = null
      rememberComponents(doc)
    }
  }
}

/** Keeps the library up to date as components are imported, renamed or deleted. */
export function startComponentLibrary(): () => void {
  ready = true
  // A persistent origin is less likely to have its storage cleared by the browser.
  void navigator.storage?.persist?.().catch(() => {})
  void hydrate()
  const stop = useStore.subscribe((state, before) => {
    if (!ready || state.doc === before.doc || state.base) return
    clearTimeout(timer)
    timer = setTimeout(() => rememberComponents(state.doc), 500)
  })
  return () => {
    clearTimeout(timer)
    stop()
  }
}

/** Puts the library into a drawing opened before it was kept. */
export function installLibrary(): void {
  const state = useStore.getState()
  const ops = libraryOps(state.doc)
  if (ops.length > 0) loadDocument(applyOps(state.doc, ops), state.file)
}
