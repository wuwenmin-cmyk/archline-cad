import { FlipHorizontal2, MoveHorizontal, MoveVertical, RulerDimensionLine } from 'lucide-react'
import { t } from './i18n'
import { apply, setTool, useStore } from './store'
import { IconButton } from './ui'
import { ChainDimension } from './icons'

/** The steps of the line being drawn, and the way its dimension line runs. */
export function DimensionCommandBar() {
  const tool = useStore((s) => s.tool)
  const step = useStore((s) => s.drawStep)
  const template = useStore((s) => s.dimensionTemplate)
  if (tool !== 'dimension' && tool !== 'annotation') return null
  const chain = template.chain === true
  const setChain = (next: boolean) => useStore.setState((s) => ({ dimensionTemplate: { ...s.dimensionTemplate, chain: next } }))
  const said =
    tool === 'annotation'
      ? step === 0
        ? t('Set start point')
        : t('Set text position')
      : step === 0
        ? t('Set start point')
        : step === 1
          ? t('Set end point')
          : t('Set dimension line')
  const axis = (template.axis as 'aligned' | 'horizontal' | 'vertical' | undefined) ?? 'aligned'
  const setAxis = (next: 'aligned' | 'horizontal' | 'vertical') => {
    const state = useStore.getState()
    const change = { axis: next, ...(next === 'aligned' ? { flip: false } : {}) }
    useStore.setState({ dimensionTemplate: { ...state.dimensionTemplate, ...change } })
    const chosen = state.selection.flatMap((id) => {
      const one = state.doc.nodes[id]
      return one?.type === 'dimension' ? [one] : []
    })
    if (chosen.length > 0) apply(chosen.map((one) => ({ op: 'update_node' as const, id: one.id, patch: change })))
  }
  const flip = () => {
    const state = useStore.getState()
    const next = !template.flip
    useStore.setState({ dimensionTemplate: { ...state.dimensionTemplate, flip: next } })
    const chosen = state.selection.flatMap((id) => {
      const one = state.doc.nodes[id]
      return one?.type === 'dimension' ? [one] : []
    })
    if (chosen.length > 0) apply(chosen.map((one) => ({ op: 'update_node' as const, id: one.id, patch: { flip: next } })))
  }
  return (
    <div className="command-bar" role="status">
      <span className="command-bar-mark" />
      <span>{said}</span>
      {tool === 'dimension' && (
        <span className="command-bar-modes">
          <IconButton title={t('Horizontal dimension')} active={axis === 'horizontal'} onClick={() => setAxis('horizontal')}>
            <MoveHorizontal size={15} />
          </IconButton>
          <IconButton title={t('Vertical dimension')} active={axis === 'vertical'} onClick={() => setAxis('vertical')}>
            <MoveVertical size={15} />
          </IconButton>
          <IconButton title={t('Aligned dimension')} active={axis === 'aligned'} onClick={() => setAxis('aligned')}>
            <RulerDimensionLine size={15} />
          </IconButton>
          <IconButton title={t('Flip the dimension line')} active={template.flip === true} onClick={flip}>
            <FlipHorizontal2 size={15} />
          </IconButton>
        </span>
      )}
      {tool === 'dimension' && (
        <button type="button" className="command-bar-action" aria-pressed={chain} title={t('Chain dimension: set several distances along one line')} onClick={() => setChain(!chain)}>
          <ChainDimension size={14} />
          {t('Chain dimension')}
        </button>
      )}
      <button type="button" className="command-bar-done" onClick={() => setTool('select')}>
        {t('Done')}
      </button>
    </div>
  )
}
