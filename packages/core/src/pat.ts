import type { Transform, Vec2 } from './geometry'
import type { PatFamily } from './pat-patterns'

/** A hatch never draws more strokes than this over one shape: the app must not crawl. */
const LIMIT = 6000

/** The dashes of one line, laid from `start`, cut to the stretch `from`..`to` of the shape. */
function dashSegments(start: number, from: number, to: number, dashes: number[]): [number, number][] {
  if (dashes.length === 0) return [[from, to]]
  const period = dashes.reduce((sum, d) => sum + Math.abs(d), 0)
  if (!(period > 1e-6)) return []
  // Begin one period before the stretch, so the phase is the same as if the line began at start.
  const phase = ((from - start) % period + period) % period
  let t = from - phase
  const out: [number, number][] = []
  while (t < to && out.length < LIMIT) {
    for (const dash of dashes) {
      const a = t
      const length = dash === 0 ? 0.1 : Math.abs(dash)
      const b = a + length
      if (dash > 0 && b > from && a < to) out.push([Math.max(a, from), Math.min(b, to)])
      // A zero is a dot: a short stroke, not an empty one.
      else if (dash === 0 && a >= from && a < to) out.push([a, Math.min(b, to)])
      t = b
      if (t >= to) break
    }
  }
  return out
}

/**
 * The strokes of an AutoCAD .pat pattern over one shape. Each line family has its angle, origin,
 * offset and dashes, all in millimetres; `spacing` scales the whole pattern, as the HATCH spacing
 * field says, and the frame's turn and scale carry it with the object.
 */
export function patStrokes(
  shape: Vec2[],
  families: PatFamily[],
  spacing: number,
  baseSpacing: number,
  angle: number,
  frame: Transform,
): [Vec2, Vec2][] {
  if (shape.length < 3 || !(spacing > 0) || !(baseSpacing > 0)) return []
  const scale = (spacing / baseSpacing) * (frame.scale ?? 1)
  const turn = ((frame.rotation ?? 0) + angle) * (Math.PI / 180)
  const strokes: [Vec2, Vec2][] = []

  for (const family of families) {
    const turnOf = turn + (family.angle * Math.PI) / 180
    const [cos, sin] = [Math.cos(turnOf), Math.sin(turnOf)]
    // The shape in this family's own directions, measured from the frame.
    const local = shape.map((p) => ({
      u: (p.x - frame.x) * cos + (p.y - frame.y) * sin,
      v: -(p.x - frame.x) * sin + (p.y - frame.y) * cos,
    }))
    const us = local.map((p) => p.u)
    const vs = local.map((p) => p.v)
    const [minU, maxU, minV, maxV] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]

    const [bx, by] = family.base
    const [dx, dy] = family.delta
    const baseU = cos * bx + sin * by
    const baseV = -sin * bx + cos * by
    const deltaU = cos * dx + sin * dy
    const deltaV = -sin * dx + cos * dy
    // The offset between two lines may be written as either of its two directions.
    const step = Math.abs(deltaV) > 1e-6 ? deltaV : deltaU
    if (Math.abs(step) < 1e-6) continue

    const stepScaled = step * scale
    const vStart = baseV * scale
    const uStart = baseU * scale
    const along = deltaU * scale
    const dashes = family.dashes.map((d) => d * scale)
    const world = (u: number, v: number): Vec2 => ({ x: frame.x + u * cos - v * sin, y: frame.y + u * sin + v * cos })

    const near = (minV - vStart) / stepScaled
    const far = (maxV - vStart) / stepScaled
    const first = Math.floor(Math.min(near, far)) - 1
    const last = Math.ceil(Math.max(near, far)) + 1
    for (let k = first; k <= last; k++) {
      const v = vStart + k * stepScaled
      if (v < minV - Math.abs(stepScaled) || v > maxV + Math.abs(stepScaled)) continue
      const start = uStart + k * along
      for (const [a, b] of dashSegments(start, minU, maxU, dashes)) {
        strokes.push([world(a, v), world(b, v)])
        if (strokes.length >= LIMIT) return strokes
      }
    }
  }
  return strokes
}
