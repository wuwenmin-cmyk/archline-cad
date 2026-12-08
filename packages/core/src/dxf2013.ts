import { arcPoints, pointInPolygon, type Bounds, type Vec2 } from './geometry'
import { outsideMass, unionMass } from './merge'
import { wallOutline } from './walls'
import { segmentsInside } from './modifiers'
import type { Registry } from './registry'
import { buildScene, boundsOf, printedScene, type SceneItem } from './scene'
import { parseColor } from './colors'
import { transformPrimitive, type Primitive } from './primitives'
import type { Document, Node } from './schema'

/** DXF 2013 keeps Chinese names: known Chinese layer names are mapped to the English names a CAD user expects. */
const ENGLISH_LAYERS: Record<string, string> = {
  layer_wall: 'Walls',
  layer_door: 'Doors',
  layer_window: 'Windows',
  layer_column: 'Columns',
  layer_circulation: 'Stairs',
  layer_furniture: 'Furniture',
  layer_landscape: 'Landscape',
  layer_fill: 'Fills',
  layer_axis: 'Grid',
  layer_text: 'Text',
  layer_annotation: 'Annotations',
  layer_symbol: 'Symbols',
  layer_frame: 'Sheets',
  layer_reference: 'Reference',
  layer_site: 'Site',
  layer_existing: 'Existing',
  layer_demolition: 'Demolition',
  layer_other: 'Other',
}

/** The ACI colours an R12 file can carry, nearest first for the colours the app draws with. */
const ACI: [number, string][] = [
  [7, '#ffffff'],
  [1, '#ff0000'],
  [2, '#ffff00'],
  [3, '#00ff00'],
  [4, '#00ffff'],
  [5, '#0000ff'],
  [6, '#ff00ff'],
  [8, '#808080'],
  [9, '#c0c0c0'],
  [250, '#333333'],
  [251, '#5b5b5b'],
  [252, '#848484'],
  [253, '#adadad'],
]

/** R12 block names allow letters, digits, underscore and hyphen; a dot is not one of them. */
const blockNameOf = (name: string | undefined, id: string): string => {
  const clean = (name || '').replace(/[^A-Za-z0-9_\-\u4e00-\u9fff]/g, '_').slice(0, 31)
  return clean || `BLOCK_${id.replace(/[^A-Za-z0-9_\-]/g, '_').slice(0, 24)}`
}

const num = (value: number) => String(Math.round(value * 1000) / 1000)
const dxfText = (text: string) => text.replace(/\r?\n/g, ' ').replace(/[^\x20-\x7e]/g, (char) => `\\U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)

/** The nearest R12 colour index to a CSS colour. */
function aciOf(color: string | undefined): number | null {
  const rgba = color ? parseColor(color) : null
  if (!rgba) return null
  let best = 7
  let bestDistance = Infinity
  for (const [index, hex] of ACI) {
    const c = parseColor(hex)!
    const distance = (rgba.r - c.r) ** 2 + (rgba.g - c.g) ** 2 + (rgba.b - c.b) ** 2
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/** A layer's English name: the civil name for a category, or a stable ASCII name for a custom one. */
function layerNames(doc: Document): Map<string, string> {
  const names = new Map<string, string>()
  let custom = 0
  for (const layer of Object.values(doc.layers)) {
    const known = ENGLISH_LAYERS[layer.id]
    if (known) names.set(layer.id, known)
    else {
      custom++
      const ascii = (layer.name ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24)
      names.set(layer.id, ascii || `Layer_${custom}`)
    }
  }
  return names
}

const pathPolyline = (layer: string, color: number | null, points: Vec2[], closed: boolean): string[] => {
  if (points.length < 2) return []
  const out = ['0', 'LWPOLYLINE', '100', 'AcDbEntity', '8', layer, ...(color === null ? [] : ['62', String(color)]), '100', 'AcDbPolyline', '90', String(points.length), '70', closed ? '1' : '0']
  for (const point of points) out.push('10', num(point.x), '20', num(-point.y))
  return out
}

/** A solid HATCH with one closed boundary: what a CAD user selects as one fill. */
const hatch = (layer: string, color: number | null, points: Vec2[]): string[] => {
  if (points.length < 3) return []
  const out = ['0', 'HATCH', '100', 'AcDbEntity', '8', layer, ...(color === null ? [] : ['62', String(color)]), '100', 'AcDbHatch', '10', '0', '20', '0', '30', '0', '210', '0', '220', '0', '230', '1', '2', 'SOLID', '70', '1', '71', '0', '91', '1', '92', '1', '72', '0', '73', '1', '93', String(points.length)]
  for (const point of points) out.push('10', num(point.x), '20', num(-point.y))
  out.push('97', '0', '75', '0', '76', '1', '98', '0')
  return out
}

const lineEntity = (layer: string, color: number | null, a: Vec2, b: Vec2) => ['0', 'LINE', '8', layer, ...(color === null ? [] : ['62', String(color)]), '10', num(a.x), '20', num(-a.y), '11', num(b.x), '21', num(-b.y)]

/** Joins the outside pieces of a path into continuous polylines rather than separate LINEs. */
function chains(segments: [Vec2, Vec2][]): { points: Vec2[]; closed: boolean }[] {
  const unused = new Set(segments.map((_, i) => i))
  const out: { points: Vec2[]; closed: boolean }[] = []
  while (unused.size > 0) {
    const first = [...unused][0]
    unused.delete(first)
    const points = [segments[first][0], segments[first][1]]
    for (;;) {
      const end = points[points.length - 1]
      let next = -1
      let reverse = false
      for (const i of unused) {
        if (Math.hypot(segments[i][0].x - end.x, segments[i][0].y - end.y) < 0.01) {
          next = i
          break
        }
        if (Math.hypot(segments[i][1].x - end.x, segments[i][1].y - end.y) < 0.01) {
          next = i
          reverse = true
          break
        }
      }
      if (next < 0) break
      unused.delete(next)
      const [a, b] = segments[next]
      points.push(reverse ? a : b)
    }
    const closed = points.length > 3 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 0.01
    if (closed) points.pop()
    out.push({ points, closed })
  }
  return out
}

/**
 * A viewport is one scene item whose primitives are the model already flattened onto its page; that
 * loses the model's layers and blocks. Expand it back into the model's own items, transformed by
 * the viewport and clipped to its frame, before the DXF is written.
 */
function expandViewports(scene: SceneItem[], doc: Document, registry: Registry, depth: number): SceneItem[] {
  if (depth > 2) return scene
  const out: SceneItem[] = []
  for (const item of scene) {
    if (item.node.type !== 'viewport') {
      out.push(item)
      continue
    }
    const node = item.node
    const model = (node.model ? doc.nodes[node.model] : undefined) ?? Object.values(doc.nodes).find((one) => one.type === 'page' && !one.layout)
    if (model?.type !== 'page' || model.layout || model.id === node.parent) {
      out.push(item)
      continue
    }
    const source = buildScene(doc, model.id, registry)
    const hidden = new Set(node.hiddenLayers ?? [])
    const visible = source.filter((one) => !(one.node.layer !== undefined && hidden.has(one.node.layer)))
    const bounds = visible.reduce<Bounds | null>((box, one) => {
      if (!one.bounds) return box
      return box ? { minX: Math.min(box.minX, one.bounds.minX), minY: Math.min(box.minY, one.bounds.minY), maxX: Math.max(box.maxX, one.bounds.maxX), maxY: Math.max(box.maxY, one.bounds.maxY) } : one.bounds
    }, null)
    if (!bounds) {
      out.push(item)
      continue
    }
    const k = 1 / (node.scale ?? 50)
    const cx = node.centerX ?? (bounds.minX + bounds.maxX) / 2
    const cy = node.centerY ?? (bounds.minY + bounds.maxY) / 2
    const tx = node.x + node.width / 2 - cx * k
    const ty = node.y + node.height / 2 - cy * k
    const frame: Vec2[] = [
      { x: node.x, y: node.y },
      { x: node.x + node.width, y: node.y },
      { x: node.x + node.width, y: node.y + node.height },
      { x: node.x, y: node.y + node.height },
    ]
    const moved = visible.flatMap((one): SceneItem[] => {
      const mapped = (p: Vec2) => ({ x: tx + p.x * k, y: ty + p.y * k })
      const prims = one.prims.map((primitive) => ({ ...transformPrimitive(primitive, { x: tx, y: ty, scale: k }), clip: [...(primitive.clip ?? []), frame] }))
      if (prims.length === 0) return []
      let transformed = one.node
      if (transformed.type === 'instance') transformed = { ...transformed, x: tx + transformed.x * k, y: ty + transformed.y * k, scale: (transformed.scale ?? 1) * k }
      if (transformed.type === 'parametric') transformed = { ...transformed, x: tx + transformed.x * k, y: ty + transformed.y * k }
      if (transformed.type === 'wall') transformed = { ...transformed, a: mapped(transformed.a), b: mapped(transformed.b), thickness: transformed.thickness * k }
      return [{ ...one, node: transformed, prims, bounds: boundsOf(prims) }]
    })
    out.push(...expandViewports(moved, doc, registry, depth + 1))
  }
  return out
}

/**
 * DXF 2013 for CAD: English layer names with ACI colours and line types, continuous LWPOLYLINEs,
 * components as BLOCKs placed with INSERT, and wall fills as HATCH. This writer keeps line weights, true
 * colour or HATCH; those are the compromises the file format itself makes.
 */
export function toDXF2013(doc: Document, containerId: string, registry: Registry, options: { marks?: boolean; only?: string[] } = {}): string {
  const names = layerNames(doc)
  const nameOf = (id: string | undefined) => (id ? names.get(id) ?? '0' : '0')
  const out: string[] = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1027', '9', '$INSUNITS', '70', '4', '9', '$MEASUREMENT', '70', '1', '0', 'ENDSEC']

  // Line types and layers travel with the geometry, so a CAD program opens it on the right layers.
  out.push(
    '0', 'SECTION', '2', 'CLASSES',
    '0', 'CLASS', '1', 'AcDbSymbolTable', '2', 'AcDbSymbolTable', '3', 'ObjectDBX Classes', '90', '0', '91', '0', '280', '0', '281', '0',
    '0', 'ENDSEC',
  )
  out.push('0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LTYPE', '100', 'AcDbSymbolTable', '70', '3')
  for (const [name, pattern] of [['CONTINUOUS', []], ['DASHED', [6, 4]], ['DASHDOT', [10, 4, 2, 4]]] as const) {
    // R12 needs the total pattern length (40) as well as the count (73) and the dashes (49).
    // 40 and 49 are real numbers in DXF, not integers: write them with a decimal point.
    out.push('0', 'LTYPE', '2', name, '70', '0', '3', name, '72', '65', '73', String(pattern.length), '40', pattern.reduce((sum, dash) => sum + Math.abs(dash), 0).toFixed(1))
    for (const dash of pattern) out.push('49', dash.toFixed(1))
  }
  out.push('0', 'ENDTAB')
  out.push('0', 'TABLE', '2', 'VPORT', '100', 'AcDbSymbolTable', '70', '1')
  out.push('0', 'VPORT', '2', '*ACTIVE', '70', '0', '10', '0.0', '20', '0.0', '11', '1.0', '21', '1.0', '12', '0.0', '22', '0.0', '13', '0.0', '23', '0.0', '14', '10.0', '24', '10.0', '15', '10.0', '25', '10.0', '16', '0.0', '26', '0.0', '36', '1.0', '17', '0.0', '27', '0.0', '37', '0.0', '40', '1000.0', '41', '1.5', '42', '1000.0', '43', '0.0', '44', '0.0', '50', '0.0', '51', '0.0', '71', '0', '72', '100', '73', '1', '74', '3', '75', '0', '76', '0', '77', '0', '78', '0')
  out.push('0', 'ENDTAB')
  out.push('0', 'TABLE', '2', 'VIEW', '100', 'AcDbSymbolTable', '70', '0', '0', 'ENDTAB')
  out.push('0', 'TABLE', '2', 'UCS', '100', 'AcDbSymbolTable', '70', '0', '0', 'ENDTAB')
  out.push('0', 'TABLE', '2', 'LAYER', '70', String(Object.keys(doc.layers).length))
  for (const layer of Object.values(doc.layers)) {
    const aci = aciOf(layer.color) ?? 7
    const ltype = layer.id === 'layer_axis' ? 'DASHDOT' : layer.dash?.length ? 'DASHED' : 'CONTINUOUS'
    out.push('0', 'LAYER', '2', nameOf(layer.id), '70', layer.locked ? '4' : '0', '62', String(aci), '6', ltype)
  }
  out.push('0', 'ENDTAB')
  // A 2013 DXF needs the application and text-style tables even though this writer only uses
  // standard settings; without APPID AutoCAD refuses the whole TABLES section.
  out.push('0', 'TABLE', '2', 'APPID', '100', 'AcDbSymbolTable', '70', '1')
  out.push('0', 'APPID', '2', 'ACAD', '70', '0')
  out.push('0', 'ENDTAB')
  out.push('0', 'TABLE', '2', 'STYLE', '100', 'AcDbSymbolTable', '70', '1')
  out.push('0', 'STYLE', '2', 'Standard', '70', '0', '40', '0.0', '41', '1.0', '50', '0.0', '71', '0', '42', '2.5', '3', 'txt', '4', '')
  out.push('0', 'ENDTAB')
  out.push('0', 'TABLE', '2', 'DIMSTYLE', '100', 'AcDbSymbolTable', '70', '1')
  out.push('0', 'DIMSTYLE', '2', 'Standard', '70', '0', '40', '1.0', '41', '2.5', '42', '0.625', '43', '3.75', '44', '1.25', '45', '0.0', '46', '0.0', '47', '0.0', '48', '0.0', '140', '2.5', '141', '2.5', '142', '0.0', '143', '0.0393700787', '144', '1.0', '145', '0.0', '146', '1.0', '147', '0.625', '148', '0.0', '71', '0', '72', '0', '73', '0', '74', '0', '75', '0', '76', '0', '77', '1', '78', '8', '170', '0', '171', '3', '172', '1', '173', '0', '174', '0', '175', '0', '176', '0', '177', '0', '178', '0', '271', '2', '272', '2', '273', '2', '274', '2', '275', '0', '276', '0', '277', '2', '278', '44', '279', '0', '280', '0', '281', '0', '282', '0', '283', '0', '284', '8', '285', '0', '286', '0', '287', '3', '288', '0')
  out.push('0', 'ENDTAB')
  const records = new Set(['*Model_Space', '*Paper_Space'])
  for (const node of Object.values(doc.nodes)) {
    if (node.type === 'component') records.add(blockNameOf(node.name, node.id))
    else if (node.type === 'parametric') records.add(blockNameOf(`${node.kind}-${node.id}`, node.id))
  }
  out.push('0', 'TABLE', '2', 'BLOCK_RECORD', '100', 'AcDbSymbolTable', '70', String(records.size))
  for (const name of records) out.push('0', 'BLOCK_RECORD', '2', name, '70', '0')
  out.push('0', 'ENDTAB', '0', 'ENDSEC')

  const all = buildScene(doc, containerId, registry)
  const scene = printedScene(options.only ? all.filter((item) => options.only!.includes(item.id)) : all, options.marks)
  const expanded = expandViewports(scene, doc, registry, 0)
  const { mass, of } = unionMass(expanded.flatMap((item) => item.prims))

  const primitives = (prims: Primitive[], node: Node | undefined): string[] => {
    const layer = nameOf(node?.layer)
    const text: string[] = []
    for (const prim of prims) {
      const color = aciOf(prim.stroke ?? node?.style?.stroke) ?? null
      if (prim.kind === 'path') {
        if (prim.stroke === 'none') continue
        // A filled wall (or another filled closed shape) becomes one SOLID per triangle; room
        // floors are backdrops and are deliberately left unfilled.
        if (prim.closed && prim.fill && prim.fill !== 'none' && !prim.backdrop && prim.points.length >= 3) {
          text.push(...hatch(layer, aciOf(prim.fill) ?? color ?? 7, prim.points))
        }
        if (prim.clip?.length) {
          const segments: [Vec2, Vec2][] = []
          for (let i = 0; i < prim.points.length - (prim.closed ? 0 : 1); i++) {
            const a = prim.points[i]
            const b = prim.points[(i + 1) % prim.points.length]
            let parts: [Vec2, Vec2][] = [[a, b]]
            for (const outline of prim.clip) parts = parts.flatMap(([from, to]) => segmentsInside(from, to, outline))
            segments.push(...parts)
          }
          for (const run of chains(segments)) text.push(...pathPolyline(layer, color, run.points, run.closed))
          continue
        }
        if (prim.union) {
          const segments: [Vec2, Vec2][] = []
          for (let i = 0; i < prim.points.length - (prim.closed ? 0 : 1); i++) {
            const a = prim.points[i]
            const b = prim.points[(i + 1) % prim.points.length]
            segments.push(...outsideMass(mass, a, b, of.get(prim)))
          }
          for (const run of chains(segments)) text.push(...pathPolyline(layer, color, run.points, run.closed))
        } else text.push(...pathPolyline(layer, color, prim.points, !!prim.closed))
      } else if (prim.kind === 'ellipse') {
        if (Math.abs(prim.rx - prim.ry) < 1e-6) {
          text.push('0', 'CIRCLE', '8', layer, ...(color === null ? [] : ['62', String(color)]), '10', num(prim.cx), '20', num(-prim.cy), '40', num(prim.rx))
        } else {
          const ring = arcPoints({ x: 0, y: 0 }, 1, 0, 360, 72).map((p) => ({ x: prim.cx + p.x * prim.rx, y: prim.cy + p.y * prim.ry }))
          text.push(...pathPolyline(layer, color, ring, true))
        }
      } else if (prim.kind === 'text') {
        if (prim.clip?.some((outline) => !pointInPolygon(prim, outline))) continue
        text.push('0', 'TEXT', '8', layer, ...(color === null ? [] : ['62', String(color)]), '10', num(prim.x), '20', num(-prim.y), '40', num(prim.size * 0.72), '1', dxfText(prim.text), '50', num(-(prim.rotation ?? 0)))
        if (prim.align === 'center' || prim.align === 'right') text.push('72', prim.align === 'center' ? '1' : '2', '11', num(prim.x), '21', num(-prim.y))
      }
    }
    return text
  }

  // A component becomes a BLOCK; each of its placements becomes INSERT, keeping its transform.
  // A parametric object (a door, window, piece of furniture) becomes a block of its own as well,
  // so a CAD user gets a block instead of a pile of lines.
  const blocks = new Map<string, { name: string; prims: Primitive[]; node?: Node }>()
  for (const item of expanded) {
    if (item.node.type === 'instance') {
      const instance = item.node as Extract<Node, { type: 'instance' }>
      const component = doc.nodes[instance.component]
      if (component?.type === 'component') {
        blocks.set(component.id, { name: blockNameOf(component.name, component.id), prims: buildScene(doc, component.id, registry).flatMap((one) => one.prims) })
      }
    } else if (item.node.type === 'parametric') {
      blocks.set(item.id, { name: blockNameOf(`${item.node.kind}-${item.id}`, item.id), prims: item.prims, node: item.node })
    }
  }
  if (blocks.size > 0 || true) {
    out.push('0', 'SECTION', '2', 'BLOCKS')
    for (const space of ['*Model_Space', '*Paper_Space']) {
      out.push('0', 'BLOCK', '8', '0', '2', space, '70', '0', '10', '0', '20', '0', '3', space)
      out.push('0', 'ENDBLK')
    }
    for (const block of blocks.values()) {
      out.push('0', 'BLOCK', '8', '0', '2', block.name, '70', '0', '10', '0', '20', '0', '3', block.name)
      out.push(...primitives(block.prims, block.node))
      out.push('0', 'ENDBLK')
    }
    out.push('0', 'ENDSEC')
  }
  out.push('0', 'SECTION', '2', 'ENTITIES')
  for (const item of scene) {
    if (item.node.type === 'instance') {
      const instance = item.node as Extract<Node, { type: 'instance' }>
      const component = doc.nodes[instance.component]
      if (component?.type !== 'component') continue
      const layer = nameOf(item.node.layer)
      const color = item.node.style?.stroke ? aciOf(item.node.style.stroke) : null
      const sx = (instance.scale ?? 1) * (instance.scaleX ?? 1) * (instance.flipX ? -1 : 1)
      const sy = (instance.scale ?? 1) * (instance.scaleY ?? 1)
      out.push('0', 'INSERT', '8', layer, ...(color === null ? [] : ['62', String(color)]), '2', blocks.get(component.id)?.name ?? blockNameOf(component.name, component.id), '10', num(instance.x), '20', num(-instance.y), '41', num(sx), '42', num(sy), '50', num(-(instance.rotation ?? 0)))
      continue
    }
    const layer = nameOf(item.node.layer)
    const color = item.node.style?.stroke ? aciOf(item.node.style.stroke) : null
    if (item.node.type === 'parametric') {
      // Its block is in BLOCK; place it where it stands.
      out.push('0', 'INSERT', '8', layer, ...(color === null ? [] : ['62', String(color)]), '2', blocks.get(item.id)?.name ?? blockNameOf(`${item.node.kind}-${item.id}`, item.id), '10', '0', '20', '0', '41', '1', '42', '1', '50', '0')
      continue
    }
    if (item.node.type === 'wall') {
      const points = wallOutline(item.node, doc)
      if (points.length >= 3) {
        const fill = aciOf(item.node.style?.fill) ?? aciOf(doc.layers[item.node.layer ?? '']?.color) ?? color ?? 7
        out.push(...hatch(layer, fill, points))
      }
      // The wall's own outline is one LWPOLYLINE, not a set of pieces.
      out.push(...pathPolyline(layer, color, wallOutline(item.node, doc), true))
      continue
    }
    out.push(...primitives(item.prims, item.node))
    void layer
    void color
  }
  out.push('0', 'ENDSEC', '0', 'EOF')
  // Every object and table record in DXF 2013 needs its own handle. Records whose name is given by
  // group 2 (a layer, a linetype, a block, a table) must keep that group 2 immediately after their
  // type; putting the handle before it makes AutoCAD ask for group 2 and receive group 5.
  const noHandle = new Set(['SECTION', 'ENDSEC', 'ENDTAB', 'EOF', 'CLASS'])
  const named = new Set(['TABLE', 'LTYPE', 'LAYER', 'VPORT', 'STYLE', 'APPID', 'DIMSTYLE', 'BLOCK_RECORD', 'BLOCK', 'INSERT'])
  const handled: string[] = []
  let handle = 1
  let i = 0
  while (i + 1 < out.length) {
    const type = out[i + 1]
    handled.push(out[i], type)
    let after = i + 1
    if (out[i] === '0' && named.has(type)) {
      for (let k = i + 2; k + 1 < out.length; k += 2) {
        if (out[k] === '2') {
          after = k + 1
          break
        }
      }
    }
    if (out[i] === '0' && !noHandle.has(type)) {
      handled.push(...out.slice(i + 2, after + 1), '5', (handle++).toString(16).toUpperCase())
    } else {
      handled.push(...out.slice(i + 2, after + 1))
    }
    i = after + 1
  }
  return handled.join('\n') + '\n'
}
