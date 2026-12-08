import { leavesOf, newId, type Node, type Op } from '@opencalque/core'
import { registry } from '../extensions'
import { t } from '../i18n'
import { apply, useStore } from '../store'
import { toast } from '../windows'

const isOpening = (node: Node): node is Extract<Node, { type: 'parametric' }> =>
  node.type === 'parametric' && (node.kind === 'arch.door' || node.kind === 'arch.window')

/** Where the number of a door or window sits: centred above it, on the same line as the opening. */
function markPosition(node: Extract<Node, { type: 'parametric' }>, width: number): { x: number; y: number } {
  const rotation = ((node.rotation ?? 0) * Math.PI) / 180
  const localX = width / 2
  const localY = -180
  return {
    x: node.x + localX * Math.cos(rotation) - localY * Math.sin(rotation),
    y: node.y + localX * Math.sin(rotation) + localY * Math.cos(rotation),
  }
}

/** Numbers the doors and windows on the page by size: M0921, C1818…, as Text objects. */
export function numberOpenings(): void {
  const { doc, scope } = useStore.getState()
  if (!scope) return
  const all = leavesOf(doc, scope)
  const openings = all.filter(isOpening).sort((a, b) => a.y - b.y || a.x - b.x)
  if (openings.length === 0) {
    toast(t('There are no doors or windows on this page to number.'))
    return
  }
  const labels = all.filter((node): node is Extract<Node, { type: 'text' }> => node.type === 'text' && typeof node.meta?.openingMark === 'string')
  /** The two digits a door or window code uses: its size in whole 100 mm. */
  const size = (value: number) => String(Math.max(0, Math.round(value / 100))).padStart(2, '0').slice(-2)
  const ops: Op[] = []
  for (const node of openings) {
    const kind = registry.parametric.get(node.kind)
    const props = kind ? registry.resolveProps(kind, node.props ?? {}) : (node.props ?? {})
    const width = Number(props.width) || (node.kind === 'arch.window' ? 1200 : 900)
    const height = Number(props.height) || (node.kind === 'arch.window' ? 1250 : 2040)
    const mark = `${node.kind === 'arch.door' ? 'M' : 'C'}${size(width)}${size(height)}`
    const at = markPosition(node, width)
    const existing = labels.filter((label) => label.meta?.openingMark === node.id)
    ops.push({ op: 'update_node', id: node.id, patch: { props: { ...node.props, mark } } })
    if (existing.length > 0) {
      for (const label of existing) ops.push({ op: 'update_node', id: label.id, patch: { text: mark, x: at.x, y: at.y, align: 'center', rotation: node.rotation ?? 0, ...(label.size === 110 || label.size === 300 ? { size: 250 } : {}) } })
    } else {
      const layer = doc.layers.layer_text ? 'layer_text' : node.layer
      ops.push({
        op: 'add_node',
        node: {
          type: 'text',
          id: newId('text'),
          parent: node.parent,
          layer,
          x: at.x,
          y: at.y,
          text: mark,
          size: 250,
          font: 'sans-serif',
          align: 'center',
          rotation: node.rotation ?? 0,
          meta: { openingMark: node.id },
        },
      })
    }
  }
  if (apply(ops)) toast(t('Numbered {n} doors and windows.', { n: openings.length }))
}

/** Takes every opening's mark and its Text object away, leaving the drawing otherwise as it is. */
export function clearOpeningNumbers(): void {
  const { doc, scope } = useStore.getState()
  if (!scope) return
  const all = leavesOf(doc, scope)
  const openings = all.filter(isOpening)
  if (openings.length === 0) return
  const labels = all.filter((node): node is Extract<Node, { type: 'text' }> => node.type === 'text' && typeof node.meta?.openingMark === 'string')
  const ops: Op[] = [
    ...labels.map((label): Op => ({ op: 'remove_node', id: label.id })),
    ...openings
      .filter((node) => node.props?.mark !== undefined && node.props.mark !== '')
      .map((node): Op => ({ op: 'update_node', id: node.id, patch: { props: { ...node.props, mark: '' } } })),
  ]
  if (ops.length === 0) return
  if (apply(ops)) toast(t('Cleared the numbers from {n} doors and windows.', { n: openings.length }))
}

/** Recomputes one selected opening's code and label after its size changes. */
export function updateOpeningNumber(): void {
  const { doc, scope, selection } = useStore.getState()
  if (!scope || selection.length !== 1) return
  const node = doc.nodes[selection[0]]
  if (!isOpening(node)) return
  const all = leavesOf(doc, scope)
  const kind = registry.parametric.get(node.kind)
  const props = kind ? registry.resolveProps(kind, node.props ?? {}) : (node.props ?? {})
  const width = Number(props.width) || (node.kind === 'arch.window' ? 1200 : 900)
  const height = Number(props.height) || (node.kind === 'arch.window' ? 1250 : 2040)
  const size = (value: number) => String(Math.max(0, Math.round(value / 100))).padStart(2, '0').slice(-2)
  const mark = `${node.kind === 'arch.door' ? 'M' : 'C'}${size(width)}${size(height)}`
  const at = markPosition(node, width)
  const labels = all.filter((label) => label.type === 'text' && label.meta?.openingMark === node.id)
  const ops: Op[] = [{ op: 'update_node', id: node.id, patch: { props: { ...node.props, mark } } }]
  if (labels.length > 0) {
    for (const label of labels) ops.push({ op: 'update_node', id: label.id, patch: { text: mark, x: at.x, y: at.y, align: 'center', rotation: node.rotation ?? 0 } })
  } else {
    ops.push({
      op: 'add_node',
      node: {
        type: 'text',
        id: newId('text'),
        parent: node.parent,
        layer: doc.layers.layer_text ? 'layer_text' : node.layer,
        x: at.x,
        y: at.y,
        text: mark,
        size: 250,
        font: 'sans-serif',
        align: 'center',
        rotation: node.rotation ?? 0,
        meta: { openingMark: node.id },
      },
    })
  }
  if (apply(ops)) toast(t('Updated the number to {mark}.', { mark }))
}
