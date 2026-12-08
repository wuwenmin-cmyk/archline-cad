import { goTo } from './instances'
import { entryName, entryTarget, isModel, placementsOf } from '../entries'
import {
  alikeTo,
  applyOps,
  boundsOf,
  buildScene,
  childrenOf,
  nodePrimitives,
  primitiveNodes,
  rootOf,
  viewportContent,
  cloneOps,
  componentsOf,
  createComponent,
  detachInstance,
  duplicatePageOps,
  groupNodes,
  modifierKind,
  moveOps,
  newId,
  orderAfter,
  pagesOf,
  orderBefore,
  ordersAt,
  placeInOps,
  removeOps,
  reorderOps,
  sceneBounds,
  transformOps,
  vectorizeOps,
  ungroupNode,
  unusedComponents,
  wallFollowOps,
  type Likeness,
  type Modifier,
  type Node,
  type Op,
  replaceWithOps,
  lookedAt,
} from '@opencalque/core'
import { zoomToFit } from './view'
import { registry } from '../extensions'
import { t, tn } from '../i18n'
import { showPage } from '../navigation'
import { apply, cancel, commit, layerHere, select, setTool, useStore } from '../store'
import { withoutFill } from '../materials'
import { gridStep } from '../view'
import { parseLength, unitSuffix } from '../units'
import { ask, toast } from '../windows'
import { withPaperContents } from './clipboard'
import { guarded } from './common'

/* What is done to the selection and to pages: delete, duplicate, transform, group, components, stacking order, alignment, styles. */

const get = useStore.getState

/**
 * The settings of the dimension tool, for the dimensions it draws next in this drawing: the style
 * among them only if this drawing has it, since the settings outlive the drawing they were made in.
 */
export function dimensionToolLook(): Record<string, unknown> {
  const { doc, dimensionTemplate } = get()
  const { dimensionStyle, ...look } = dimensionTemplate
  return typeof dimensionStyle === 'string' && doc.dimensionStyles?.[dimensionStyle] ? { ...look, dimensionStyle } : look
}

/**
 * Ends typing into a text. A text left empty is removed (or never added, when it was new), since
 * an empty text cannot be seen or clicked. Afterwards the text is selected with the select tool.
 */
export function finishTextEdit(): void {
  const { editingText, doc } = get()
  if (!editingText) return
  useStore.setState({ editingText: null })
  const node = doc.nodes[editingText.id]
  // A text with no words cannot be seen; an annotation with none is still an arrow, a grid line still a line.
  const empty = node?.type === 'annotation' || node?.type === 'gridline' ? false : node?.type !== 'text' || node.text.trim() === ''
  if (!empty) commit()
  else {
    cancel()
    if (!editingText.create && get().doc.nodes[editingText.id]) apply([{ op: 'remove_node', id: editingText.id }])
  }
  setTool('select')
  select(empty ? [] : [editingText.id])
}

export function deleteSelection(): void {
  const { doc, selection } = get()
  apply(removeOps(doc, selection))
}

export function duplicateSelection(): void {
  const { doc, selection } = get()
  // A paper is duplicated with what is on it, beside the original rather than over it.
  const all = withPaperContents(selection)
  const papers = selection.map((id) => doc.nodes[id]).filter((node) => node?.type === 'paper')
  const d = papers.length > 0 ? { x: Math.max(...papers.map((p) => (p.type === 'paper' ? p.width : 0))) * 1.1, y: 0 } : { x: 200, y: 200 }
  const copies = all.map((id) => ({ of: id, ...cloneOps(doc, id, d) }))
  if (apply(copies.flatMap((copy) => copy.ops))) select(copies.filter((copy) => selection.includes(copy.of)).map((copy) => copy.id))
}

/**
 * Turns, mirrors or resizes the selection as one thing, about the middle of the box around it.
 * A paper takes what is on it along.
 */
export function transformSelection(change: { rotation?: number; mirror?: 'horizontal' | 'vertical'; scale?: number }): void {
  const { doc, scope, selection } = get()
  const box = sceneBounds(buildScene(doc, scope, registry).filter((item) => selection.includes(item.id)))
  if (!box || (change.scale !== undefined && !(change.scale > 0))) return
  const nodes = selection.map((id) => doc.nodes[id])
  // A door or a window turns about the middle of its opening, on the wall, not about the box
  // around its swing: that box is asymmetric, and mirroring about it pushed the opening off the wall.
  let pivot = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
  const opening = nodes.length === 1 ? nodes[0] : undefined
  if (opening?.type === 'parametric' && (opening.kind === 'arch.door' || opening.kind === 'arch.window')) {
    const kind = registry.parametric.get(opening.kind)
    const props = kind ? registry.resolveProps(kind, opening.props ?? {}) : (opening.props ?? {})
    const width = Number(props.width) || (opening.kind === 'arch.window' ? 1200 : 900)
    const angle = ((opening.rotation ?? 0) * Math.PI) / 180
    pivot = { x: opening.x + (width / 2) * Math.cos(angle), y: opening.y + (width / 2) * Math.sin(angle) }
  }
  // Top to bottom is left to right followed by a half turn.
  const rotation = (change.rotation ?? 0) + (change.mirror === 'vertical' ? 180 : 0)
  apply(transformOps(doc, nodes, { pivot, mirror: change.mirror !== undefined, rotation, scale: change.scale }, registry))
}

/**
 * Adds a modifier of the given kind to each selected object. One with a width and a height, such
 * as a crop, starts a little inside the selection, so that it is seen to do something; its corners
 * can then be dragged on the drawing.
 */
export function addModifier(type: string): void {
  const { doc, scope, selection } = get()
  const kind = modifierKind(registry, type)
  const box = sceneBounds(buildScene(doc, scope, registry).filter((item) => selection.includes(item.id)))
  if (!kind || !box) return
  const sized = kind.params.some((p) => p.key === 'width') && kind.params.some((p) => p.key === 'height')
  // A little inside the selection along its length; across something thin (a line), comfortably around it, so there are corners to drag.
  const longest = Math.max(box.maxX - box.minX, box.maxY - box.minY, 1)
  const span = (min: number, max: number) => (max - min < longest * 0.2 ? { from: (min + max) / 2 - longest * 0.15, size: longest * 0.3 } : { from: min + (max - min) * 0.15, size: (max - min) * 0.7 })
  const across = span(box.minX, box.maxX)
  const down = span(box.minY, box.maxY)
  const added: Modifier = {
    type,
    frame: sized ? { x: across.from, y: down.from } : { x: box.minX, y: box.minY },
    // A repeat starts with steps that clear the object by a fifth of its size, rounded to a tidy length.
    params: sized ? { width: across.size, height: down.size } : type === 'array' ? { dx: Math.ceil(((box.maxX - box.minX) * 1.2) / 10) * 10 || 1000, dy: Math.ceil(((box.maxY - box.minY) * 1.2) / 10) * 10 || 1000 } : {},
  }
  apply(selection.map((id): Op => ({ op: 'update_node', id, patch: { modifiers: [...(doc.nodes[id].modifiers ?? []), added] } })))
}

/** The polylines and polygons among the selection. */
const selectedPolylines = () => {
  const { doc, selection } = get()
  return selection.flatMap((id) => {
    const node = doc.nodes[id]
    return node?.type === 'polyline' ? [node] : []
  })
}
export const canClosePolylines = () => selectedPolylines().some((n) => !n.closed && n.points.length >= 3)
export const canOpenPolylines = () => selectedPolylines().some((n) => n.closed)
export const canCurvePolylines = () => selectedPolylines().some((n) => !n.smooth)
export const canStraightenPolylines = () => selectedPolylines().some((n) => n.smooth)
/** Closes or opens the selected polylines, or curves or straightens them; null takes the property away. */
export function setPolylines(patch: { closed?: true | null; smooth?: true | null }): void {
  apply(selectedPolylines().map((n): Op => ({ op: 'update_node', id: n.id, patch })))
}

/** Adds an empty page after the others and shows it. */
export function addPage(): void {
  const id = newId('page')
  const name = t('Page {n}', { n: pagesOf(get().doc).length + 1 })
  if (apply([{ op: 'add_node', node: { id, type: 'page', name } }])) showPage(id)
}

/** Makes a copy of a page, with what is on it, and shows the copy. */
export function duplicatePage(id: string): void {
  const { doc } = get()
  const page = doc.nodes[id]
  if (!page) return
  const copy = duplicatePageOps(doc, id, t('{name} (copy)', { name: page.name ?? '' }))
  if (apply(copy.ops)) showPage(copy.id)
}

/** The scene items of the selection, each with the box it takes up. */
function selectedBoxes() {
  const { doc, scope, selection } = get()
  return buildScene(doc, scope, registry).flatMap((item) => (selection.includes(item.id) && item.bounds ? [{ node: item.node, box: item.bounds }] : []))
}

/** The operations that move one selected object by `d`. */
const shift = (node: Node, d: { x: number; y: number }): Op[] => (d.x === 0 && d.y === 0 ? [] : moveOps(get().doc, node, d))

/** Lines the selected objects up on one side, or on the middle, of the box around them all. */
export function alignSelection(to: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'): void {
  const items = selectedBoxes()
  if (items.length < 2) return
  const all = sceneBounds(items.map((item) => ({ bounds: item.box }) as never))!
  apply(
    items.flatMap(({ node, box }) => {
      const dx = to === 'left' ? all.minX - box.minX : to === 'right' ? all.maxX - box.maxX : to === 'center' ? (all.minX + all.maxX - box.minX - box.maxX) / 2 : 0
      const dy = to === 'top' ? all.minY - box.minY : to === 'bottom' ? all.maxY - box.maxY : to === 'middle' ? (all.minY + all.maxY - box.minY - box.maxY) / 2 : 0
      return shift(node, { x: dx, y: dy })
    }),
  )
}

/** Spaces the selected objects evenly between the first and the last, which stay where they are. */
export function distributeSelection(along: 'x' | 'y'): void {
  const [min, max] = along === 'x' ? (['minX', 'maxX'] as const) : (['minY', 'maxY'] as const)
  const items = selectedBoxes().sort((p, q) => p.box[min] + p.box[max] - q.box[min] - q.box[max])
  if (items.length < 3) return
  // The same gap between each object and the next, whatever their sizes.
  const taken = items.reduce((sum, item) => sum + item.box[max] - item.box[min], 0)
  const gap = (items[items.length - 1].box[max] - items[0].box[min] - taken) / (items.length - 1)
  let at = items[0].box[min]
  apply(
    items.flatMap(({ node, box }) => {
      const d = at - box[min]
      at += box[max] - box[min] + gap
      return shift(node, along === 'x' ? { x: d, y: 0 } : { x: 0, y: d })
    }),
  )
}

/**
 * Takes the look of an object (colours, weight, dashes, fill). With objects selected they are given
 * it; with none, its line colour and fill become those of what is drawn next.
 */
/**
 * What the eyedropper gives `target` of the look of `source`: its style, and between walls, or
 * between rooms, its material. A wall, or a floor of a material, takes no fill of its own: its
 * material gives it.
 */
function lookFrom(source: Node, target: Node): Record<string, unknown> {
  const material = target.type === source.type && (target.type === 'wall' || target.type === 'room') ? { material: (source as { material?: string }).material ?? null } : {}
  const made = 'material' in material ? material.material : (target as { material?: string }).material
  const style = target.type === 'wall' || (target.type === 'room' && made) ? withoutFill(source.style) : source.style
  return { style: style ?? null, ...material }
}

export function pickStyle(source: Node): void {
  const { selection, doc } = get()
  // A placed component looks as its component does and takes no look of its own.
  const targets = selection.filter((id) => id !== source.id && doc.nodes[id]?.type !== 'instance')
  if (targets.length === 0 && selection.some((id) => doc.nodes[id]?.type === 'instance')) {
    toast(t('A component looks as it is drawn, in the colour of its layer: change the component, or put it on another layer.'))
  } else if (targets.length > 0) {
    if (apply(targets.map((id): Op => ({ op: 'update_node', id, patch: lookFrom(source, doc.nodes[id]) })))) toast(tn(targets.length, 'Style given to {n} object', 'Style given to {n} objects'))
  } else {
    // What the bar above the tools shows, which is what the next shapes take: the colour of their lines and their fill.
    useStore.setState({ drawColor: source.style?.stroke ?? null, drawFill: source.style?.fill ?? null, drawPattern: source.style?.pattern ?? null })
    toast(t('Style picked up: the next shapes you draw will have it'))
  }
  setTool('select')
}

/**
 * Adds to the selection what is alike to it in the way said (`alikeTo`), among what can be picked
 * where the editing is: the walls of one material and thickness, the placements of one component…
 */
export function selectAlike(by: Likeness): void {
  const { doc, scope, selection } = get()
  const chosen = selection.map((id) => doc.nodes[id]).filter(Boolean)
  const pickable = buildScene(doc, scope, registry)
    .filter((item) => !item.locked)
    .map((item) => item.node)
  const found = alikeTo(chosen, pickable, by, registry).map((node) => node.id)
  const ids = [...new Set([...selection, ...found])]
  select(ids)
  toast(tn(ids.length, '{n} object selected', '{n} objects selected'))
}

/** Moves the selection by whole steps of the grid as it is shown; `dx` and `dy` count steps. */
export function nudgeSelection(dx: number, dy: number): void {
  const { doc, selection, view } = get()
  const step = gridStep(view.zoom, doc.settings?.grid)
  const d = { x: dx * step, y: dy * step }
  const nodes = selection.map((id) => doc.nodes[id])
  apply([...nodes.flatMap((node) => moveOps(doc, node, d)), ...wallFollowOps(doc, nodes, d, registry)])
}

export const groupSelection = () =>
  guarded(() => {
    const { doc, selection } = get()
    const result = groupNodes(doc, selection)
    if (apply(result.ops)) select([result.groupId])
  })

/**
 * Dissolves every selected group, and turns every selected component into objects of the drawing
 * that no longer follow it, leaving what was inside selected.
 */
export const ungroupSelection = () =>
  guarded(() => {
    let { doc } = get()
    const ops: Op[] = []
    const freed: string[] = []
    for (const id of get().selection) {
      const type = doc.nodes[id]?.type
      if (type === 'group') {
        const result = ungroupNode(doc, id)
        doc = result.doc
        ops.push(...result.ops)
        freed.push(...result.childIds)
      } else if (type === 'instance') {
        const result = detachInstance(doc, id, registry)
        doc = result.doc
        ops.push(...result.ops)
        freed.push(...result.ids)
      } else freed.push(id)
    }
    if (apply(ops)) select(freed)
  })

/**
 * Vectorizes the one selected parametric object: the shapes it draws become a group in its place,
 * to be edited one by one, over the white it was backed with (`vectorizeOps`).
 */
export const vectorizeSelection = () =>
  guarded(() => {
    const { doc, selection } = get()
    const node = doc.nodes[selection[0]]
    if (selection.length === 1 && node?.type === 'table') {
      const made = vectorizeOps(doc, node.id, registry, { group: t('Table of quantities'), backing: '' })
      if (!made || !apply(made.ops)) return
      select([made.id])
      return toast(t('Vectorized into a group of lines and texts. It no longer follows the drawing.'))
    }
    if (selection.length !== 1 || node?.type !== 'parametric') return
    const kind = registry.parametric.get(node.kind)
    const made = vectorizeOps(doc, node.id, registry, { group: kind ? t(kind.label) : node.kind, backing: t('White background') })
    if (!made || !apply(made.ops)) return
    select([made.id])
    toast(kind?.opening ? t('Vectorized into a group of its shapes. It no longer cuts the wall it is in.') : t('Vectorized into a group of its shapes.'))
  })

/**
 * Makes every placement of one entry of the Components panel (a component, or a model of
 * parametric objects) a placement of another, saying how many; a component left so is placed
 * nowhere any more, which it says too.
 */
export function replaceInstances(from: string, to: string): void {
  const { doc } = get()
  const target = entryTarget(doc, to)
  if (!target) return
  const { ops, skipped } = replaceWithOps(doc, placementsOf(doc, from).map((node) => node.id), target)
  const names = { from: entryName(doc, from), to: entryName(doc, to) }
  if (ops.length > 0 && !apply(ops)) return
  const replaced = placementsOf(doc, from).length - skipped
  const done = tn(replaced, 'One instance of “{from}” now places “{to}”.', '{n} instances of “{from}” now place “{to}”.', names)
  const kept = skipped > 0 ? ` ${tn(skipped, 'One inside “{to}” itself was kept.', '{n} inside “{to}” itself were kept.', names)}` : ''
  const left = skipped === 0 && !isModel(from) ? ` ${t('“{from}” is placed nowhere any more: delete it if it is not wanted.', names)}` : ''
  toast(`${done}${kept}${left}`)
}

/** Deletes an entry: a component with its placements, or every object of a model, once the user has said yes. */
export function deleteEntry(entry: string): void {
  if (!isModel(entry)) return deleteComponent(entry)
  const { doc } = get()
  const objects = placementsOf(doc, entry)
  if (objects.length === 0) return
  const name = entryName(doc, entry)
  ask({
    title: t('Delete them'),
    message: tn(objects.length, 'The one “{name}” in the drawing will be deleted.', 'The {n} “{name}” in the drawing will be deleted.', { name }),
    action: t('Delete'),
    run: () => apply(removeOps(get().doc, objects.map((node) => node.id))),
  })
}

/**
 * Selects the objects of a model together, to be changed at once from the Properties panel: there
 * where most of them lie (a page, a group or a component), saying how many lie elsewhere.
 */
export function editModel(entry: string): void {
  const { doc } = get()
  const objects = placementsOf(doc, entry)
  if (objects.length === 0) return
  const by = new Map<string, string[]>()
  for (const node of objects) if (node.parent !== null) by.set(node.parent, [...(by.get(node.parent) ?? []), node.id])
  const [, most] = [...by.entries()].reduce((best, next) => (next[1].length > best[1].length ? next : best))
  if (!goTo(most[0])) return
  select(most)
  const elsewhere = objects.length - most.length
  if (elsewhere > 0) toast(tn(elsewhere, 'One more lies elsewhere: the eye beside it goes to it.', '{n} more lie elsewhere: the eye beside them goes to each.'))
}

export const makeComponent = () =>
  guarded(() => {
    const { doc, selection } = get()
    // A viewpoint stays on the page, whose plan it looks at and where its view is shown (`createComponent` leaves it there).
    if (selection.every((id) => doc.nodes[id]?.type === 'camera')) return toast(t('A viewpoint stays on the page, whose plan it looks at: it cannot go in a component.'))
    const name = t('Component {n}', { n: componentsOf(doc).length + 1 })
    const result = createComponent(doc, registry, selection, name)
    if (apply(result.ops)) select([result.instanceId])
  })

/**
 * Moves the view selected (a 3D view, an elevation, a section) to another page, still looking at
 * the plan it looked at (`page`), and goes there with it selected and in sight: a sheet of views
 * kept apart from the plan.
 */
export const moveViewToPage = (pageId: string) =>
  guarded(() => {
    const { doc, selection } = get()
    const node = selection.length === 1 ? doc.nodes[selection[0]] : undefined
    if (!node || (node.type !== 'elevation' && node.type !== 'camera') || doc.nodes[pageId]?.type !== 'page') return
    const looked = lookedAt(doc, node)
    if (!apply([{ op: 'update_node', id: node.id, patch: { parent: pageId, page: looked === pageId ? null : looked } }])) return
    showPage(pageId)
    select([node.id])
    zoomToFit()
  })

/** Deletes a component of the drawing and every placement of it, once the user has said yes. */
export function deleteComponent(id: string): void {
  const { doc } = get()
  const component = doc.nodes[id]
  if (component?.type !== 'component') return
  const name = component.name ?? id
  const placed = Object.values(doc.nodes).filter((node) => node.type === 'instance' && node.component === id).length
  ask({
    title: t('Delete component'),
    message:
      placed === 0
        ? t('“{name}” is placed nowhere in the drawing.', { name })
        : tn(placed, '“{name}” is placed once in the drawing, and that placement goes with it.', '“{name}” is placed {n} times in the drawing, and those placements go with it.', { name }),
    action: t('Delete'),
    run: () => apply([{ op: 'remove_node', id }]),
  })
}

/** Deletes the components the drawing shows nowhere (`unusedComponents`), once the user has said yes. */
export function deleteUnusedComponents(): void {
  const unused = unusedComponents(get().doc)
  if (unused.length === 0) return
  ask({
    title: t('Delete unused components'),
    message: tn(unused.length, '{n} component is placed nowhere in the drawing.', '{n} components are placed nowhere in the drawing.'),
    action: t('Delete'),
    run: () => apply(removeOps(get().doc, unused)),
  })
}

/**
 * Changes what the selection is drawn over: all the way to the front or back, or one step past
 * the next object in that direction. The selected objects keep their order among themselves.
 */
export function reorderSelection(to: 'front' | 'forward' | 'backward' | 'back'): void {
  const { scope, selection } = get()
  let { doc } = get()
  const ops: Op[] = []
  const up = to === 'front' || to === 'forward'
  // Bottom to top. Moving up starts with the topmost so one selected object never jumps another;
  // sending to the front or back is done in the order that keeps them as they were.
  const picked = childrenOf(doc, scope).filter((n) => selection.includes(n.id))
  const sequence = to === 'forward' || to === 'back' ? [...picked].reverse() : picked
  for (const node of sequence) {
    const siblings = childrenOf(doc, scope)
    const at = siblings.findIndex((n) => n.id === node.id)
    const neighbour = siblings[at + (up ? 1 : -1)]
    if (!neighbour || ((to === 'forward' || to === 'backward') && selection.includes(neighbour.id))) continue
    const order =
      to === 'front'
        ? orderAfter(siblings.map((n) => n.order))
        : to === 'back'
          ? orderBefore(siblings.map((n) => n.order))
          : // Just past its neighbour, among the others: above it going up, under it going down.
            ordersAt(
              siblings.filter((n) => n.id !== node.id),
              at + (up ? 1 : -1),
              1,
              up ? 'below' : 'above',
            )[0]
    // Each is placed among the others as they are once those before it have moved.
    const op: Op = { op: 'update_node', id: node.id, patch: { order } }
    doc = applyOps(doc, [op])
    ops.push(op)
  }
  apply(ops)
}

/**
 * Puts objects in a group, or next to an object wherever it is (in a group or not), from the
 * Structure list. What is selected afterwards is what can be selected where the selection is
 * made: the objects, if they are now among what is being edited; else the group they went into,
 * or the group holding it.
 */
export function placeIn(ids: string[], parent: string, target?: { id: string; after: boolean }): void {
  const { doc, scope } = get()
  const ops = placeInOps(doc, ids, parent, target, registry)
  if (ops.length === 0 || !apply(ops)) return
  if (parent === scope) return select(ids)
  let outer = parent
  while (get().doc.nodes[outer]?.parent && get().doc.nodes[outer]!.parent !== scope) outer = get().doc.nodes[outer]!.parent!
  select(get().doc.nodes[outer]?.parent === scope ? [outer] : [])
}

/** Puts objects, or pages, just before or just after another, keeping their own order (as dragged in a list). */
export function moveInOrder(ids: string[], target: string, after: boolean): void {
  const ops = reorderOps(get().doc, ids, target, after)
  if (ops.length > 0) apply(ops)
}

/**
 * Starts drawing a view. On a layout it frames paper; on a model it frames a part of the plan and
 * puts the view of that part on the first layout, or one made now. The page being drawn on stays.
 */
export function openViewTool(): void {
  const { doc } = get()
  if (!pagesOf(doc).some((one) => one.layout)) {
    const id = newId('page')
    const paper = newId('paper')
    if (!apply([
      { op: 'add_node', node: { id, type: 'page', name: t('Layout {n}', { n: 1 }), layout: true } },
      { op: 'add_node', node: { id: paper, type: 'paper', parent: id, x: 0, y: 0, width: 420, height: 297, scale: 1, titleBlock: {} } },
    ])) return
  }
  setTool('view')
}

/**
 * Makes a view of what is selected, on the first layout page (or a new one): the view is framed on
 * the selection's bounds, at the scale that fits it in a viewport, and the selection stays on the
 * model page it was on.
 */
export function viewFromSelection(): void {
  const { doc, scope, selection } = get()
  const source = rootOf(doc, scope)
  if (!source || source.type !== 'page' || source.layout) return toast(t('Select something on a model page to make a view of it.'))
  if (selection.length === 0) return
  const ctx = { doc, registry, depth: 0 }
  const bounds = boundsOf(selection.flatMap((id) => (doc.nodes[id] ? nodePrimitives(doc.nodes[id], ctx) : [])))
  if (!bounds) return toast(t('What is selected draws nothing to frame.'))
  const width = 380
  const height = 240
  const viewport = newId('viewport')
  const widthOnModel = Math.max(1, bounds.maxX - bounds.minX)
  const heightOnModel = Math.max(1, bounds.maxY - bounds.minY)
  const scale = Math.max(1, Math.ceil(Math.max(widthOnModel / (width * 0.9), heightOnModel / (height * 0.9))))
  // The last layout is the one being filled: sending a view goes there, not to the first.
  const existing = pagesOf(doc).filter((page) => page.layout).at(-1)
  const layoutId = existing?.id ?? newId('page')
  const paper = existing ? childrenOf(doc, existing.id).find((child) => child.type === 'paper') : undefined
  const ops: Op[] = []
  if (!existing) {
    const paperId = newId('paper')
    ops.push(
      { op: 'add_node', node: { id: layoutId, type: 'page', name: t('Layout {n}', { n: pagesOf(doc).filter((page) => page.layout).length + 1 }), layout: true } },
      { op: 'add_node', node: { id: paperId, type: 'paper', parent: layoutId, x: 0, y: 0, width: 420, height: 297, scale: 1, titleBlock: {} } },
    )
  }
  const atX = (paper?.x ?? 0) + 20
  const atY = (paper?.y ?? 0) + 20
  ops.push({
    op: 'add_node',
    node: {
      id: viewport,
      type: 'viewport',
      parent: layoutId,
      x: atX,
      y: atY,
      width,
      height,
      model: source.id,
      scale,
      centerX: (bounds.minX + bounds.maxX) / 2,
      centerY: (bounds.minY + bounds.maxY) / 2,
      ...(doc.layers.layer_frame ? { layer: 'layer_frame' } : {}),
    },
  })
  if (!apply(ops)) return
  showPage(layoutId)
  select([viewport])
  zoomToFit()
  toast(t('A view of the selection was made on a layout.'))
}

/** Sends a view framed on the model to a layout, sized to a sheet and fitted to what it framed. */
export function sendViewToLayout(target?: string): void {
  const { doc, selection } = get()
  const node = selection.length === 1 ? doc.nodes[selection[0]] : undefined
  if (node?.type !== 'viewport' || node.parent === null) return
  const parent = doc.nodes[node.parent]
  if (parent?.type === 'page' && parent.layout) return toast(t('This view is already on a layout.'))
  const named = target ? doc.nodes[target] : undefined
  const existing = named?.type === 'page' && named.layout ? named : pagesOf(doc).filter((page) => page.layout).at(-1)
  const layoutId = existing?.id ?? newId('page')
  const paper = existing ? childrenOf(doc, existing.id).find((child) => child.type === 'paper') : undefined
  const paperId = paper?.id ?? newId('paper')
  // The same crop, at the same proportions: the view on the sheet is the view that was framed.
  const chosen = node.scale !== undefined && node.scale > 1 ? node.scale : null
  const factor = Math.min(380 / Math.max(1, node.width), 240 / Math.max(1, node.height))
  const scale = chosen ?? 1 / factor
  const width = node.width / scale
  const height = node.height / scale
  const ops: Op[] = []
  if (!existing) ops.push(
    { op: 'add_node', node: { id: layoutId, type: 'page', name: t('Layout {n}', { n: 1 }), layout: true } },
    { op: 'add_node', node: { id: paperId, type: 'paper', parent: layoutId, x: 0, y: 0, width: 420, height: 297, scale: 1, titleBlock: {} } },
  )
  if (existing && !paper) ops.push({ op: 'add_node', node: { id: paperId, type: 'paper', parent: layoutId, x: 0, y: 0, width: 420, height: 297, scale: 1, titleBlock: {} } })
  ops.push({
    op: 'update_node',
    id: node.id,
    patch: {
      parent: layoutId,
      // Centre the view on the sheet, inside a small margin, so it needs no moving by hand.
      x: (paper?.x ?? 0) + Math.max(10, ((paper?.width ?? 420) - width) / 2),
      y: (paper?.y ?? 0) + Math.max(10, ((paper?.height ?? 297) - height) / 2),
      width,
      height,
      scale,
      ...(doc.layers.layer_frame ? { layer: 'layer_frame' } : {}),
    },
  })
  if (!apply(ops)) return
  showPage(layoutId)
  select([node.id])
  zoomToFit()
  toast(t('The view was sent to a layout.'))
}

/** Turns a view into a group holding what it showed, its crop kept: the copy no longer updates. */
export function explodeView(): void {
  const { doc, selection } = get()
  const node = selection.length === 1 ? doc.nodes[selection[0]] : undefined
  if (node?.type !== 'viewport' || node.parent === null) return
  const content = viewportContent(node, { doc, registry, depth: 0 }).filter((primitive) => !primitive.texture && !primitive.clip)
  if (content.length === 0) return toast(t('This view shows nothing to explode.'))
  const id = newId('group')
  const children = primitiveNodes(content, id, node.layer)
  const ops: Op[] = [
    { op: 'remove_node', id: node.id },
    {
      op: 'add_node',
      node: {
        type: 'group',
        id,
        parent: node.parent,
        order: node.order,
        ...(node.name ? { name: node.name } : {}),
        ...(node.layer ? { layer: node.layer } : {}),
        modifiers: [{ type: 'crop', frame: { x: node.x, y: node.y }, params: { width: node.width, height: node.height } }],
      },
    },
    ...children.map((node): Op => ({ op: 'add_node', node })),
  ]
  if (!apply(ops)) return
  select([id])
  toast(t('The view is now a group of what it showed; it no longer follows the model.'))
}

/**
 * Puts the elevations selected one over another, a floor height apart, to make a whole building's
 * facade by hand: the lowest stays where it is, each above it moves up by the height a floor is
 * drawn at its own scale, and all line up at its left edge.
 */
export function stackElevations(): void {
  const { doc, selection } = get()
  const views = selection.map((id) => doc.nodes[id]).filter((node): node is Extract<Node, { type: 'elevation' }> => node?.type === 'elevation')
  if (views.length < 2) {
    toast(t('Select at least two elevations to stack.'))
    return
  }
  const answer = window.prompt(t('Floor height in {unit}, e.g. 3000', { unit: unitSuffix() || 'mm' }), '3000')
  if (answer === null) return
  const height = parseLength(answer)
  if (height === null || height <= 0) {
    toast(t('Enter the floor height as a number, e.g. 3000.'))
    return
  }
  // The lowest view stays; the others go above it in the order they stand now.
  const order = [...views].sort((a, b) => b.y - a.y)
  const x = order[0].x
  let y = order[0].y
  const ops: Op[] = []
  for (const view of order.slice(1)) {
    y -= height * (order[order.indexOf(view) - 1].scale ?? 1)
    ops.push({ op: 'update_node', id: view.id, patch: { x, y } })
  }
  if (apply(ops)) toast(tn(ops.length, 'Stacked {n} elevation above the one below.', 'Stacked {n} elevations above the one below.', { n: ops.length }))
}

export function runCommand(id: string): void {
  const { doc, scope, selection } = get()
  guarded(() => registry.commands.get(id)?.run({ doc, scope, selection, activeLayer: layerHere().layer, apply }))
}
