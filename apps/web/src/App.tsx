import { useEffect, useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { About } from './About'
import { Feedback } from './Feedback'
import { DrawingSettingsWindow } from './DrawingSettingsWindow'
import { importDxfComponentsFrom, startUp } from './actions'
import { startAutosave } from './autosave'
import { carriesFiles, openDropped } from './drop'
import { CommandPalette } from './CommandPalette'
import { ComponentLibraryWindow } from './ComponentLibraryWindow'
import { ContextMenu } from './ContextMenu'
import { handleKeyDown } from './commands'
import { ExportDialog } from './ExportDialog'
import { t } from './i18n'
import { Layout } from './Layout'
import { AssistantPanel } from './panels/AssistantPanel'
import { useWindows } from './windows'
import { ChijianTopbar } from './ChijianTopbar'
import { platform } from './platform'
import { installLibrary, startComponentLibrary } from './componentLibrary'
import { startRecovery } from './recovery'
import { startWorkspace } from './workspace'
import { Preferences } from './Preferences'
import { QuestionWindow } from './QuestionWindow'
import { StandardWindow } from './StandardWindow'
import { apply, isDirty, loadDocument, useStore } from './store'
import { componentsOf, parseDocument } from '@opencalque/core'
import { classifyLayerOps } from './layers'
import { watchScrubKey } from './ui'
import { Welcome } from './Welcome'
import { Warehouse } from './WarehouseDialog'

/**
 * Lets files be dropped anywhere on the window, from a file manager or the desktop. While they
 * are over it, a veil says what dropping will do; without this the browser would leave the app to
 * show the file instead.
 */
function DropTarget() {
  const [over, setOver] = useState(false)
  useEffect(() => {
    // Entering a child fires before leaving its parent, so what is counted is how deep the pointer is.
    let depth = 0
    const outside = (e: DragEvent) => carriesFiles(e.dataTransfer)
    const onEnter = (e: DragEvent) => {
      if (!outside(e)) return
      depth++
      setOver(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!outside(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setOver(false)
    }
    const onOver = (e: DragEvent) => {
      if (outside(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!outside(e)) return
      depth = 0
      setOver(false)
      // The assistant's message box takes pictures for itself; anywhere else, the files are for the drawing.
      if ((e.target as Element | null)?.closest?.('.assistant-composer')) return
      e.preventDefault()
      // Dropped on the drawing, a picture lands where it was dropped.
      const canvas = document.querySelector('.stage canvas')
      const box = canvas?.getBoundingClientRect()
      const onDrawing = box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
      const { view } = useStore.getState()
      const at = onDrawing ? { x: (e.clientX - box.left - view.x) / view.zoom, y: (e.clientY - box.top - view.y) / view.zoom } : undefined
      openDropped([...(e.dataTransfer?.files ?? [])], at)
    }
    // Heard on the way down, before the panels: their own drag and drop (for rearranging them)
    // would otherwise swallow the files.
    const events = [['dragenter', onEnter], ['dragleave', onLeave], ['dragover', onOver], ['drop', onDrop]] as const
    for (const [name, handler] of events) window.addEventListener(name, handler, true)
    return () => {
      for (const [name, handler] of events) window.removeEventListener(name, handler, true)
    }
  }, [])
  if (!over) return null
  return (
    <div className="drop-veil">
      <p>{t('Drop a picture or a PDF to trace it, or a drawing to open it')}</p>
    </div>
  )
}

export function App() {
  const name = useStore((s) => s.doc.name)
  const assistantOpen = useWindows((s) => s.assistantOpen)
  const documentId = useStore((s) => s.doc.id)
  const dirty = useStore(isDirty)
  const fileName = useStore((s) => s.file?.name)

  useEffect(() => {
    startUp()
    // The desktop app asks its own questions (before closing with unsaved changes, before reaching a new service); it needs the words in this language.
    platform.setDialogLabels({
      unsaved: t('You have unsaved changes.'),
      discard: t('Discard changes'),
      cancel: t('Cancel'),
      connect: t('Let the assistant connect to {origin}?'),
      connectDetail: t('ArchLine CAD reaches an AI service only at an address set in Preferences. Allow it if you entered this address yourself.'),
      allow: t('Allow'),
      deny: t('Do not allow'),
    })
  }, [])
  useEffect(startAutosave, [])
  useEffect(startRecovery, [])
  // A browser tab has no close dialog of its own: ask before it is lost.
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  // After the recovery, the next start is a new, empty drawing: the recovered drawing is kept as
  // a file, not forced open again. This runs before the workspace is read.
  useEffect(() => {
    const flag = 'archline.blank.start.v1'
    try {
      if (localStorage.getItem(flag)) return
      localStorage.removeItem('opencalque.workspace')
      localStorage.setItem(flag, '1')
    } catch {
      // Without storage the app starts on its own new drawing anyway.
    }
  }, [])
  useEffect(startWorkspace, [])
  // The furniture drawing files that were lost with the library are made into components once.
  useEffect(() => {
    const flag = 'archline.recovered.furniture.v1'
    try {
      if (localStorage.getItem(flag)) return
    } catch {
      return
    }
    void (async () => {
      const names = ['单人沙发椅5.dxf', '单人沙发椅6.dxf', '双人大床.dxf', '坐立人.dxf', '行走的人6.dxf']
      const have = new Set(componentsOf(useStore.getState().doc).map((component) => component.name ?? component.id))
      const files: { name: string; content: string }[] = []
      for (const name of names) {
        if (have.has(name.replace(/\.dxf$/i, ''))) continue
        try {
          const response = await fetch(`./recovery/furniture/${encodeURIComponent(name)}`, { cache: 'no-store' })
          if (response.ok) files.push({ name, content: await response.text() })
        } catch {
          // The other files still come in when one cannot be read.
        }
      }
      if (files.length > 0) importDxfComponentsFrom(files)
      try {
        localStorage.setItem(flag, '1')
      } catch {
        // Without storage it is tried again on the next visit; names already there are skipped.
      }
    })()
  }, [])
  // The old tracing picture that came with the recovered drawing is taken out: at the drawing's
  // scale it reads as a stray plan at the origin, and it is not part of the drawing itself.
  useEffect(() => {
    const state = useStore.getState()
    const ops = Object.values(state.doc.nodes).flatMap((node) => {
      if (node.type !== 'image' || !node.name?.startsWith('877d303b10cb196eb2c7da8cb5567b7c')) return []
      return [{ op: 'remove_node' as const, id: node.id }]
    })
    if (ops.length > 0) apply(ops)
  }, [documentId])
  // A drawing gets its standard layers, and what it holds is put on them, before it is worked in.
  useEffect(() => {
    const state = useStore.getState()
    const ops = classifyLayerOps(state.doc)
    if (ops.length > 0) apply(ops)
  }, [documentId])
  // The components kept for every drawing belong in the one restored from the last visit too:
  // otherwise a component imported yesterday is in the library but missing from its panel today.
  useEffect(installLibrary, [])
  useEffect(startComponentLibrary, [])
  useEffect(watchScrubKey, [])
  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
  useEffect(() => {
    platform.setDirty(dirty)
  }, [dirty])
  useEffect(() => {
    document.title = `${dirty ? '● ' : ''}${fileName ?? name} – ArchLine CAD`
  }, [dirty, fileName, name])

  return (
    <div className="app">
      <ChijianTopbar />
      <Layout />
      {assistantOpen && (
        <aside className="assistant-drawer" aria-label={t('Assistant')}>
          <header>
            <strong>{t('Assistant')}</strong>
            <button title={t('Close')} aria-label={t('Close')} onClick={() => useWindows.setState({ assistantOpen: false })}>
              <X size={16} />
            </button>
          </header>
          <AssistantPanel />
        </aside>
      )}
      <button className="ai-rail-launch" title={t('Assistant')} aria-label={t('Assistant')} onClick={() => useWindows.setState({ assistantOpen: !assistantOpen })}>
        <Sparkles size={22} />
      </button>
      <CommandPalette />
      <ComponentLibraryWindow />
      <Preferences />
      <ContextMenu />
      <Warehouse />
      <Welcome />
      <ExportDialog />
      <DrawingSettingsWindow />
      <StandardWindow />
      <About />
      <Feedback />
      <QuestionWindow />
      <DropTarget />
    </div>
  )
}
