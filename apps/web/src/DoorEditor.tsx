import { useEffect, useRef } from 'react'
import { t } from './i18n'
import { apply, useStore } from './store'
import { useWindows } from './windows'

type SymbolValues = Record<string, unknown> & { hinge?: string }

/**
 * The Thin door's symbol editor: the same drawing as the plan, large, with its numbers beside it.
 * It is a page of its own (public/door-editor.html) so the drawing and the code's numbers stay in
 * one place; applying writes the result into the door's `symbol` parameter.
 */
export function DoorEditor() {
  const id = useWindows((s) => s.doorEditor)
  const node = useStore((s) => (id ? s.doc.nodes[id] : null))
  const frame = useRef<HTMLIFrameElement>(null)
  const close = () => useWindows.setState({ doorEditor: null })

  useEffect(() => {
    if (!id) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [id])

  if (!id || !node || node.type !== 'parametric' || node.kind !== 'arch.door') return null
  const props = node.props as Record<string, unknown>
  const symbol = typeof props.symbol === 'string' ? props.symbol : ''
  const hinge = props.hinge === 'Left' ? 'Left' : 'Right'
  const src = `./door-editor.html?symbol=${encodeURIComponent(symbol)}&hinge=${hinge}`

  const read = (): SymbolValues | null => {
    const win = frame.current?.contentWindow as { getDoorSymbol?: () => SymbolValues } | null
    const value = win?.getDoorSymbol?.()
    return value && typeof value === 'object' ? value : null
  }

  const withSymbol = (base: Record<string, unknown>, value: SymbolValues): Record<string, unknown> => ({
    ...base,
    symbol: JSON.stringify(value),
    hinge: value.hinge === 'Left' ? 'Left' : 'Right',
  })

  const applyOne = () => {
    const value = read()
    if (!value) return
    apply([{ op: 'update_node', id, patch: { props: withSymbol(props, value) } }])
    close()
  }

  const applyAll = () => {
    const value = read()
    if (!value) return
    const doors = Object.values(useStore.getState().doc.nodes).flatMap((n) =>
      n.type === 'parametric' && n.kind === 'arch.door' && (n.props as Record<string, unknown>).style === 'Thin' ? [n] : [],
    )
    apply(
      doors.map((n) => ({
        op: 'update_node' as const,
        id: n.id,
        patch: { props: withSymbol(n.props as Record<string, unknown>, value) },
      })),
    )
    close()
  }

  return (
    <div className="palette-backdrop" onMouseDown={close}>
      <div className="dialog door-editor" role="dialog" aria-label={t('Door symbol')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="dialog-head">
          <h2>{t('Door symbol')}</h2>
          <button className="text-button" onClick={close}>
            {t('Close')}
          </button>
        </header>
        <iframe ref={frame} className="door-editor-frame" src={src} title={t('Door symbol')} />
        <footer className="door-editor-actions">
          <button className="text-button" onClick={close}>
            {t('Cancel')}
          </button>
          <span className="door-editor-spacer" />
          <button className="text-button" onClick={applyAll}>
            {t('Apply to all Thin doors')}
          </button>
          <button className="primary-button" onClick={applyOne}>
            {t('Apply to this door')}
          </button>
        </footer>
      </div>
    </div>
  )
}
