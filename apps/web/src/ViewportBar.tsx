import { Pencil, Scaling } from 'lucide-react'
import { showPanel } from './dock'
import { t } from './i18n'
import { apply, useStore } from './store'

/** What can be done to a view while it is selected: its scale, its scale label, and going into it. */
export function ViewportBar() {
  const node = useStore((s) => {
    if (s.selection.length !== 1) return undefined
    const one = s.doc.nodes[s.selection[0]]
    return one?.type === 'viewport' ? one : undefined
  })
  if (!node) return null
  const scale = node.scale ?? 50
  const setScale = (value: number) => value > 0 && apply([{ op: 'update_node', id: node.id, patch: { scale: value } }])
  const toggleScale = () => apply([{ op: 'update_node', id: node.id, patch: { showScale: !node.showScale } }])
  const edit = () => {
    useStore.setState({ activeViewport: node.id })
    showPanel('properties')
  }
  return (
    <div className="command-bar viewport-bar" role="status">
      <span className="command-bar-mark" />
      <span>{t('View')}</span>
      <label className="viewport-bar-scale" title={t('Drawing scale of this view, as the N of 1:N')}>
        <span>1:</span>
        <input
          inputMode="numeric"
          defaultValue={scale}
          key={scale}
          onBlur={(e) => {
            const value = Number(e.target.value)
            if (Number.isFinite(value) && value > 0 && value !== scale) setScale(value)
            else e.target.value = String(scale)
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
      <button type="button" className="command-bar-action" onClick={toggleScale} aria-pressed={node.showScale === true}>
        <Scaling size={14} />
        {t('Add scale')}
      </button>
      <button type="button" className="command-bar-action" onClick={edit}>
        <Pencil size={14} />
        {t('Edit')}
      </button>
    </div>
  )
}
