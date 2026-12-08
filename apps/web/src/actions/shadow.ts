import { leavesOf, mergedOutlines, newId, orderBefore, roomAt, wallOutline, type Node, type NodeInput, type Op, type PathPrim, type Vec2 } from '@opencalque/core'
import { t } from '../i18n'
import { usePrefs } from '../prefs'
import { apply, select, useStore } from '../store'
import { toast } from '../windows'

/** How far apart two ends of a run of the outline may be to count as meeting, in millimetres. */
const NEAR = 0.5
/** The shelves whose filled shapes are part of the building's footprint: floors, slabs, terraces. */
const FOOTPRINT_LAYERS = new Set(['layer_fill', 'layer_wall', 'layer_column', 'layer_landscape', 'layer_site', 'layer_other'])

const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) < NEAR

/** A closed shape of the building: its walls, its rooms and the filled slabs and terraces on it. */
function footprints(doc: ReturnType<typeof useStore.getState>['doc'], scope: string): PathPrim[] {
  const out: PathPrim[] = []
  for (const node of leavesOf(doc, scope)) {
    if (node.type === 'wall') {
      const points = wallOutline(node, doc)
      if (points.length > 2) out.push({ kind: 'path', points, closed: true, union: 'building', stroke: '#000000' })
      continue
    }
    if (node.type === 'room') {
      const region = roomAt(doc, scope, { x: node.x, y: node.y })
      if (region && region.outline.length > 2) out.push({ kind: 'path', points: region.outline, closed: true, union: 'building', stroke: '#000000' })
      continue
    }
    if (node.type !== 'rect' && node.type !== 'polyline' && node.type !== 'ellipse') continue
    if (node.layer && !FOOTPRINT_LAYERS.has(node.layer)) continue
    const filled = (node.style?.fill !== undefined && node.style.fill !== 'none') || (node.style?.pattern !== undefined && node.style.pattern.kind !== 'None')
    if (!filled) continue
    let points: Vec2[] = []
    if (node.type === 'rect') {
      const corners = [
        { x: node.x, y: node.y },
        { x: node.x + node.width, y: node.y },
        { x: node.x + node.width, y: node.y + node.height },
        { x: node.x, y: node.y + node.height },
      ]
      if (node.rotation) {
        const a = (node.rotation * Math.PI) / 180
        const cx = node.x + node.width / 2
        const cy = node.y + node.height / 2
        points = corners.map((p) => ({ x: cx + (p.x - cx) * Math.cos(a) - (p.y - cy) * Math.sin(a), y: cy + (p.x - cx) * Math.sin(a) + (p.y - cy) * Math.cos(a) }))
      } else points = corners
    } else if (node.type === 'polyline') {
      if (node.closed) points = node.points
    } else {
      const a = ((node.rotation ?? 0) * Math.PI) / 180
      for (let i = 0; i < 32; i++) {
        const angle = (i / 32) * Math.PI * 2
        const x = Math.cos(angle) * node.rx
        const y = Math.sin(angle) * node.ry
        points.push({ x: node.cx + x * Math.cos(a) - y * Math.sin(a), y: node.cy + x * Math.sin(a) + y * Math.cos(a) })
      }
    }
    if (points.length > 2) out.push({ kind: 'path', points, closed: true, union: 'building', stroke: '#000000' })
  }
  // Walls may enclose a floor without a room node: sample the spaces they close, so the shadow is
  // a filled footprint rather than the thin band of the walls themselves.
  const wallPoints = out.flatMap((shape) => shape.points)
  if (wallPoints.length > 0) {
    const xs = wallPoints.map((point) => point.x)
    const ys = wallPoints.map((point) => point.y)
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const step = Math.max(250, Math.min(1000, Math.max(maxX - minX, maxY - minY) / 25))
    const found = new Set<string>()
    let samples = 0
    for (let x = minX + step / 2; x < maxX && samples < 1200; x += step) {
      for (let y = minY + step / 2; y < maxY && samples < 1200; y += step) {
        samples++
        const region = roomAt(doc, scope, { x, y })
        if (!region || region.outline.length < 3) continue
        const key = region.outline.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(';')
        if (found.has(key)) continue
        found.add(key)
        out.push({ kind: 'path', points: region.outline, closed: true, union: 'building', stroke: '#000000' })
      }
    }
  }
  return out
}

/** The closed runs the outside edges of the footprint make, as points in drawing order. */
function outlineLoops(lines: PathPrim[]): Vec2[][] {
  const open = new Set(lines.map((_, i) => i))
  const loops: Vec2[][] = []
  while (open.size > 0) {
    const first = [...open][0]
    open.delete(first)
    if (lines[first].closed) {
      if (lines[first].points.length > 2) loops.push([...lines[first].points])
      continue
    }
    const points = [...lines[first].points]
    let guard = lines.length + 2
    while (guard-- > 0 && points.length > 2 && !near(points[0], points[points.length - 1])) {
      const end = points[points.length - 1]
      let next = -1
      let reversed = false
      for (const index of open) {
        const candidate = lines[index].points
        if (near(candidate[0], end)) {
          next = index
          break
        }
        if (near(candidate[candidate.length - 1], end)) {
          next = index
          reversed = true
          break
        }
      }
      if (next < 0) break
      open.delete(next)
      const candidate = lines[next].points
      points.push(...(reversed ? [...candidate].reverse() : candidate).slice(1))
    }
    if (points.length > 2) loops.push(points)
  }
  return loops
}

const areaOf = (points: Vec2[]) => {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum / 2)
}

/** The hull around every point, for a plan whose outside runs do not make one closed line. */
function hullOf(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec2[] = []
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop()
    lower.push(point)
  }
  const upper: Vec2[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const point = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop()
    upper.push(point)
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1))
}

/**
 * Draws the outer shadow of the building's footprint as one editable group: the footprint swept
 * along the sun's direction. Walls, room floors and the filled slabs on a plan all count as the
 * building. The group is ordinary geometry, made once and separate from the plan afterwards.
 */
export function generateWallShadows(): void {
  const { doc, scope } = useStore.getState()
  if (!scope) return
  const shapes = footprints(doc, scope)
  if (shapes.length === 0) {
    toast(t('There are no walls or floors on this page to cast a shadow.'))
    return
  }
  const distance = Math.max(10, Math.min(1000, usePrefs.getState().wallShadowDistance))
  const azimuth = usePrefs.getState().wallShadowAzimuth
  // 0 degrees is north, clockwise: 135 degrees puts the shadow down and to the right.
  const radians = (azimuth * Math.PI) / 180
  const offset = { x: Math.sin(radians) * distance, y: -Math.cos(radians) * distance }
  const loops = outlineLoops(mergedOutlines(shapes)).sort((a, b) => areaOf(b) - areaOf(a))
  if (loops.length === 0) {
    const hull = hullOf(shapes.flatMap((shape) => shape.points))
    if (hull.length > 2) loops.push(hull)
  }
  if (loops.length === 0) {
    toast(t('There are no closed walls or floors on this page to cast a shadow.'))
    return
  }
  const outer = loops[0]
  const groupId = newId('group')
  const siblings = Object.values(doc.nodes).filter((node) => node.parent === scope)
  const order = orderBefore(siblings.map((node) => node.order))
  const group: NodeInput = {
    id: groupId,
    type: 'group',
    parent: scope,
    order,
    ...(doc.layers.layer_fill ? { layer: 'layer_fill' } : {}),
    name: t('Wall shadows'),
    meta: { wallShadow: { distance, azimuth } },
  }
  // One quad for each outside edge the sun reaches: the shadow lies outside the building, never
  // over its walls or rooms. The contour's winding says which side of an edge is outside.
  const signed = outer.reduce((sum, point, i) => {
    const next = outer[(i + 1) % outer.length]
    return sum + point.x * next.y - next.x * point.y
  }, 0)
  // The edges the sun reaches, in contour order. A contiguous run of them becomes one closed
  // polyline: out along the shifted edge, back along the wall edge. It fills the band only, and
  // is one shape to drag and reshape.
  const picked: { a: Vec2; b: Vec2 }[] = []
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]
    const b = outer[(i + 1) % outer.length]
    const along = { x: b.x - a.x, y: b.y - a.y }
    const length = Math.hypot(along.x, along.y)
    if (length < 1e-6) continue
    const normal = signed > 0 ? { x: along.y / length, y: -along.x / length } : { x: -along.y / length, y: along.x / length }
    if (normal.x * offset.x + normal.y * offset.y > 0) picked.push({ a, b })
  }
  // The longest run, so the shadow is one continuous outline rather than several islands.
  let runStart = 0
  let runLength = 0
  for (let i = 0; i < picked.length; i++) {
    if (i > 0 && near(picked[i - 1].b, picked[i].a)) continue
    let length = 1
    while (length < picked.length && near(picked[i + length - 1].b, picked[(i + length) % picked.length].a)) length++
    if (length > runLength) {
      runLength = length
      runStart = i
    }
  }
  const run = Array.from({ length: runLength }, (_, i) => picked[(runStart + i) % picked.length])
  const points: Vec2[] = []
  for (const edge of run) points.push({ x: edge.a.x + offset.x, y: edge.a.y + offset.y }, { x: edge.b.x + offset.x, y: edge.b.y + offset.y })
  for (const edge of [...run].reverse()) points.push(edge.b, edge.a)
  if (run.length === 0) {
    toast(t('The sun on this plan is behind the building: no outside wall casts a shadow.'))
    return
  }
  const ops: Op[] = [
    { op: 'add_node', node: group },
    {
      op: 'add_node',
      node: {
        type: 'polyline',
        parent: groupId,
        closed: true,
        points,
        style: { fill: '#2b2a261f', stroke: 'none' },
      },
    },
  ]
  if (!apply(ops)) return
  select([groupId])
  toast(t('Wall shadows made into one editable shape. Move or reshape it as you like; it no longer follows the walls.'))
}
