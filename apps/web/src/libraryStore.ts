/**
 * The component library, kept in IndexedDB as well as in localStorage. IndexedDB is not held to
 * the few megabytes localStorage allows, so a library of imported line drawings and pictures
 * survives where localStorage would have refused it.
 */
const DATABASE = 'archline-cad'
const STORE = 'library'
const RECORD = 'components'

export interface StoredLibrary {
  text: string
  updated: number
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'))
      return
    }
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be opened'))
  })
}

export async function readLibrary(): Promise<StoredLibrary | null> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(RECORD)
      request.onsuccess = () => {
        const value = request.result
        resolve(value && typeof value.text === 'string' ? { text: value.text, updated: Number(value.updated) || 0 } : null)
      }
      request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be read'))
    })
  } finally {
    db.close()
  }
}

export async function writeLibrary(text: string, updated: number): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      transaction.objectStore(STORE).put({ text, updated }, RECORD)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB could not be written'))
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB write was aborted'))
    })
  } finally {
    db.close()
  }
}
