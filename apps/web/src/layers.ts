import { rootOf, type Document, type Node, type Op } from '@opencalque/core'
import { t } from './i18n'

/** The layers a drawing is kept in, by what is drawn: walls, doors, windows and the rest. */
export interface LayerCategory {
  id: string
  name: string
  color: string
  /** A dash pattern in screen pixels; absent is solid. */
  dash?: number[]
  /** Set on the reference layer: what is traced over should not be picked by mistake. */
  locked?: boolean
}

export const LAYER_CATEGORIES: LayerCategory[] = [
  { id: 'layer_wall', name: t('Layer: Walls'), color: '#2b2a26' },
  { id: 'layer_door', name: t('Layer: Doors'), color: '#8a5a2b' },
  { id: 'layer_window', name: t('Layer: Windows'), color: '#3f6b78' },
  { id: 'layer_column', name: t('Layer: Columns'), color: '#2b2a26' },
  { id: 'layer_circulation', name: t('Layer: Stairs and lifts'), color: '#4f6b6b' },
  { id: 'layer_furniture', name: t('Layer: Components'), color: '#5f7d5a' },
  { id: 'layer_landscape', name: t('Layer: Landscape'), color: '#5b7a4f' },
  { id: 'layer_fill', name: t('Layer: Fills'), color: '#9a958a' },
  { id: 'layer_axis', name: t('Layer: Grid lines'), color: '#a14a3f', dash: [10, 4, 2, 4] },
  { id: 'layer_text', name: t('Layer: Text'), color: '#4a4842' },
  { id: 'layer_annotation', name: t('Layer: Annotations'), color: '#4f6b52' },
  { id: 'layer_symbol', name: t('Layer: Symbols'), color: '#8a5a2b' },
  { id: 'layer_frame', name: t('Layer: Sheets'), color: '#5a5750' },
  { id: 'layer_reference', name: t('Layer: Reference'), color: '#b6afa2', dash: [6, 4], locked: true },
  { id: 'layer_site', name: t('Layer: Site'), color: '#8a8070' },
  { id: 'layer_existing', name: t('Layer: Existing'), color: '#9a958a', dash: [4, 3] },
  { id: 'layer_demolition', name: t('Layer: Demolition'), color: '#a34a3f', dash: [6, 3] },
  { id: 'layer_other', name: t('Layer: Other'), color: '#7d786d' },
]

/** The colours the category layers had before the drawing palette was made architectural. */
const EARLIER_COLORS: Record<string, string> = {
  layer_wall: '#1f1f1f',
  layer_door: '#b45309',
  layer_window: '#0369a1',
  layer_column: '#b91c1c',
  layer_circulation: '#0e7490',
  layer_furniture: '#15803d',
  layer_landscape: '#4d7c0f',
  layer_fill: '#9aa3b2',
  layer_axis: '#a16207',
  layer_text: '#0f766e',
  layer_annotation: '#7c3aed',
  layer_symbol: '#c2410c',
  layer_frame: '#475569',
  layer_reference: '#94a3b8',
  layer_site: '#78716c',
  layer_existing: '#9ca3af',
  layer_demolition: '#dc2626',
  layer_other: '#6b7280',
}

/** The ids the app classifies into; a layer of the user's own is not one of them. */
export const CATEGORY_IDS = new Set(LAYER_CATEGORIES.map((one) => one.id))
const KEPT_LAYERS = new Set(['layer_1', ...CATEGORY_IDS])
export const isCategoryLayer = (id: string): boolean => CATEGORY_IDS.has(id)
/** What a layer is called in the interface: its category's name, or its own. */
export function layerLabel(layer: { id: string; name: string }): string {
  const category = LAYER_CATEGORIES.find((one) => one.id === layer.id)
  return category ? t(category.name) : layer.name.startsWith('Layer:') ? t(layer.name) : layer.name
}

const PLANT = /plant|tree|shrub|bush|flower|盆栽|绿植|植物|花草|树木|乔木|灌木|草本|花卉|植栽/i
const CIRCULATION = /stair|stairs|step|lift|elevator|escalator|ramp|楼梯|电梯|扶梯|坡道/i
const SYMBOL = /compass|north|symbol|marker|指北|符号/i
const FILLED = (node: Node): boolean => {
  if (node.type !== 'rect' && node.type !== 'ellipse' && node.type !== 'polyline') return false
  const pattern = node.style?.pattern
  const fill = node.style?.fill
  return (!!pattern && pattern.kind !== 'None') || (!!fill && fill !== 'none')
}

/** The category a node belongs in, by its type and, for a parametric object, its kind. */
export function categoryOf(node: Node, doc?: Document): string | undefined {
  if (node.type === 'page' || node.type === 'component') return undefined
  switch (node.type) {
    case 'wall':
      return 'layer_wall'
    case 'text':
      return 'layer_text'
    case 'dimension':
    case 'annotation':
    case 'room':
    case 'table':
      return 'layer_annotation'
    case 'gridline':
      return 'layer_axis'
    case 'paper':
    case 'viewport':
      return 'layer_frame'
    case 'image':
      return 'layer_reference'
    case 'rect':
    case 'ellipse':
    case 'polyline':
      return FILLED(node) ? 'layer_fill' : 'layer_other'
    case 'instance': {
      const name = doc?.nodes[node.component]?.name ?? ''
      if (PLANT.test(name)) return 'layer_landscape'
      if (CIRCULATION.test(name)) return 'layer_circulation'
      return 'layer_furniture'
    }
    case 'parametric': {
      const kind = node.kind
      if (/door/i.test(kind)) return 'layer_door'
      if (/window/i.test(kind)) return 'layer_window'
      if (/column/i.test(kind)) return 'layer_column'
      if (CIRCULATION.test(kind)) return 'layer_circulation'
      if (PLANT.test(kind)) return 'layer_landscape'
      if (SYMBOL.test(kind)) return 'layer_symbol'
      return 'layer_furniture'
    }
    default:
      return 'layer_other'
  }
}

/** The operations that make the category layers this drawing lacks, and name old ones in the current language. */
export function categoryLayerOps(doc: Document): Op[] {
  return LAYER_CATEGORIES.flatMap((category): Op[] => {
    const layer = doc.layers[category.id]
    if (!layer) {
      return [
        {
          op: 'add_layer',
          layer: { id: category.id, name: category.name, color: category.color, ...(category.dash ? { dash: category.dash } : {}), ...(category.locked ? { locked: true } : {}) },
        },
      ]
    }
    const patch: Record<string, unknown> = {}
    // The first version saved the key "Layer: Other" as its name; the name is put right.
    if (layer.name.startsWith('Layer:')) patch.name = category.name
    if (category.locked && layer.locked !== true) patch.locked = true
    // Category layers take the civil palette, unless the person chose a colour of their own.
    if ((layer.color === undefined || layer.color === EARLIER_COLORS[category.id]) && layer.color !== category.color) patch.color = category.color
    if (category.dash && layer.dash === undefined) patch.dash = category.dash
    return Object.keys(patch).length > 0 ? [{ op: 'update_layer', id: category.id, patch }] : []
  })
}

/**
 * The operations that put every object drawn into its category layer. An object already on a
 * layer of the user's own stays there; one on the first layer, or on none, moves.
 */
export function classifyLayerOps(doc: Document): Op[] {
  const ops = categoryLayerOps(doc)
  const here = new Set([...ops.flatMap((op) => (op.op === 'add_layer' ? [op.layer.id] : []))])
  for (const node of Object.values(doc.nodes)) {
    if (rootOf(doc, node.parent)?.type === 'component') continue
    const category = categoryOf(node, doc)
    if (!category || node.layer === category) continue
    if (node.layer !== undefined && !KEPT_LAYERS.has(node.layer) && !here.has(node.layer)) continue
    ops.push({ op: 'update_node', id: node.id, patch: { layer: category } })
  }
  return ops
}

/** The layer a tool draws on, when the drawing has its category layers. */
export function layerForTool(tool: string, placing: { type: string; kind?: string; table?: unknown } | null, doc: Document): string | undefined {
  const has = (id: string) => doc.layers[id] !== undefined
  const pick = (id: string) => (has(id) ? id : undefined)
  if (tool === 'wall') return pick('layer_wall')
  if (tool === 'text') return pick('layer_text')
  if (tool === 'dimension' || tool === 'annotation' || tool === 'room') return pick('layer_annotation')
  if (tool === 'gridline') return pick('layer_axis')
  if (tool === 'paper') return pick('layer_frame')
  if (tool === 'line' || tool === 'curve' || tool === 'arc' || tool === 'rect' || tool === 'ellipse' || tool === 'circle') return pick('layer_other')
  if (tool === 'place' && placing) {
    if (placing.type === 'instance' || placing.type === 'library') return pick('layer_furniture')
    if (placing.type === 'table') return pick('layer_annotation')
    if (placing.type === 'parametric' && placing.kind) {
      if (/door/i.test(placing.kind)) return pick('layer_door')
      if (/window/i.test(placing.kind)) return pick('layer_window')
      if (/column/i.test(placing.kind)) return pick('layer_column')
      if (CIRCULATION.test(placing.kind)) return pick('layer_circulation')
      if (PLANT.test(placing.kind)) return pick('layer_landscape')
      if (SYMBOL.test(placing.kind)) return pick('layer_symbol')
      return pick('layer_furniture')
    }
  }
  return undefined
}
