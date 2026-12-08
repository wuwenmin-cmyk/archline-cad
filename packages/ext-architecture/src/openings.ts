import { arcPoints, type ParametricKind, type Primitive } from '@opencalque/core'
import { doorSolids, windowSolids } from './openingSolids'
import { atLeast, circle, clamp, count, HEAVY, HEIGHT, HINGED_WINDOW, hingedRight, LEAVES, line, LOOSE_WALL, mirrorAcross, mirrorAlong, onRails, OTHER_SIDE, outline, pt, THIN, WIDTH, WINDOW_FRAME } from './shared'

/* Doors and windows: openings that cut the wall they are placed on, drawn along +X, the wall's line, and told its thickness. */

/*
 * The kinds of door. Hinged: 'Single', 'Double'. Sliding: 'Sliding on wall', a leaf hung in front
 * of the wall's +Y face that slides along it; 'Double sliding on wall', two that part; 'Pocket', a
 * leaf that slides into the wall; and 'Sliding', the glazed door of an outside wall, its leaves on
 * rails in its frame (the only sliding door before 1.13, and what the value still means).
 */
const HINGED = ['Single', 'Double']
const ON_WALL = ['Sliding on wall', 'Double sliding on wall']
/** Those that slide one way, which `slide` says. */
const ONE_WAY = ['Sliding on wall', 'Pocket']
/** How far a glazed sliding door or window is open: its first leaf slid over the next, in per cent of the way. Shut when left out. */
const OPENED = (shown: (props: Record<string, any>) => boolean) => ({ key: 'opened', label: 'Opened', type: 'number' as const, unit: 'percent' as const, default: 0, shown })
/**
 * Which way a door that slides one way goes, or, on rails, which leaf slides: the first to the right
 * (as before 2.2), or the last to the left (`onRails`).
 */
const SLIDES_TO = (shown: (props: Record<string, any>) => boolean) => ({ key: 'slide', label: 'Slides to', type: 'string' as const, default: 'Right', options: ['Left', 'Right'], shown })

/** A rectangle, dashed when it shows where something goes rather than where it is. */
const box = (x0: number, y0: number, x1: number, y1: number, dash?: number[]): Primitive => ({
  kind: 'path',
  points: [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)],
  closed: true,
  ...(dash ? { dash, ...THIN } : {}),
})
const OPEN = [40, 25]

/** The numbers the Thin door symbol is drawn with; a door can carry its own, in `symbol`. */
export interface DoorSymbol {
  jw: number
  jd: number
  nd: number
  nh: number
  jxL: number
  jxR: number
  jy: number
  side: 1 | -1
  wallMode: 'outside' | 'inside' | 'through'
  t: number
  along: number
  gap: number
  hr: number
}

const DOOR_SYMBOL: DoorSymbol = {
  jw: 75,
  jd: 122,
  nd: 24,
  nh: 35,
  jxL: -52,
  jxR: 75,
  jy: 0,
  side: 1,
  wallMode: 'outside',
  t: 44,
  along: 79,
  gap: 27,
  hr: 25,
}

const bounded = (value: unknown, fallback: number, min: number, max: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? clamp(n, min, max) : fallback
}

/** What a door's `symbol` says, with the defaults for what it leaves out or says badly. */
export function doorSymbolOf(value: unknown): DoorSymbol {
  let raw: Record<string, unknown> = {}
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      if (parsed && typeof parsed === 'object') raw = parsed as Record<string, unknown>
    } catch {
      // A symbol that is not JSON is the default one.
    }
  } else if (value && typeof value === 'object') {
    raw = value as Record<string, unknown>
  }
  const mode = raw.wallMode
  return {
    jw: bounded(raw.jw, DOOR_SYMBOL.jw, 10, 300),
    jd: bounded(raw.jd, DOOR_SYMBOL.jd, 10, 600),
    nd: bounded(raw.nd, DOOR_SYMBOL.nd, 0, 100),
    nh: bounded(raw.nh, DOOR_SYMBOL.nh, 0, 200),
    jxL: bounded(raw.jxL, DOOR_SYMBOL.jxL, -1000, 1000),
    jxR: bounded(raw.jxR, DOOR_SYMBOL.jxR, -1000, 1000),
    jy: bounded(raw.jy, DOOR_SYMBOL.jy, -1000, 1000),
    side: raw.side === -1 ? -1 : 1,
    wallMode: mode === 'inside' || mode === 'through' ? mode : 'outside',
    t: bounded(raw.t, DOOR_SYMBOL.t, 10, 150),
    along: bounded(raw.along, DOOR_SYMBOL.along, -500, 1000),
    gap: bounded(raw.gap, DOOR_SYMBOL.gap, 0, 200),
    hr: bounded(raw.hr, DOOR_SYMBOL.hr, 5, 100),
  }
}
/** An arrow along +X from `x0` to `x1`, at `y`. */
const arrow = (x0: number, x1: number, y: number): Primitive[] => {
  const head = Math.min(60, Math.abs(x1 - x0) / 3) * Math.sign(x1 - x0)
  return [line([pt(x0, y), pt(x1, y)], THIN), line([pt(x1 - head, y - Math.abs(head) / 2), pt(x1, y), pt(x1 - head, y + Math.abs(head) / 2)], THIN)]
}

export const door: ParametricKind = {
  kind: 'arch.door',
  category: 'architecture',
  label: 'Door',
  description: 'Place it on a wall: it cuts the opening and follows the wall. Off a wall it stands alone.',
  params: [
    // A double door starts wider and taller than a single one.
    { ...WIDTH, defaultOf: ({ type }) => (type === 'Double' ? 1500 : type === 'Sliding' ? 2600 : WIDTH.default) },
    { ...HEIGHT(2040), defaultOf: ({ type }) => (type === 'Double' ? 2300 : type === 'Sliding' ? 1600 : 2040) },
    // A door can start above the floor, as a window does: a raised threshold, room left under it for a floor's finish.
    { key: 'sillHeight', label: 'Sill height', type: 'number', default: 0, unit: 'length' },
    { key: 'type', label: 'Type', type: 'string', default: 'Single', options: ['Single', 'Double', ...ON_WALL, 'Pocket', 'Sliding', 'Opening only'] },
    // The plan symbol: the standard CAD door, or the thin leaf with round handles and U-shaped jambs.
    { key: 'style', label: 'Style', type: 'string', default: 'Thin', options: ['Standard', 'Thin'], shown: ({ type }) => type === 'Single' || type === 'Double' || type === 'Sliding' },
    // The Thin symbol's numbers, written by the door symbol editor; hidden from Properties.
    { key: 'symbol', label: 'Symbol', type: 'string', default: '', shown: () => false },
    { key: 'hinge', label: 'Hinge', type: 'string', default: 'Left', options: ['Left', 'Right'], shown: ({ type }) => type === 'Single' },
    { key: 'angle', label: 'Open angle', type: 'number', default: 90, unit: 'angle', shown: ({ type }) => HINGED.includes(type) },
    { key: 'leaves', label: 'Leaves', type: 'number', default: 2, shown: ({ type, style }) => type === 'Sliding' && style !== 'Thin' },
    OPENED(({ type, style }) => type === 'Sliding' && style !== 'Thin'),
    SLIDES_TO(({ type }) => ONE_WAY.includes(type) || type === 'Sliding'),
    OTHER_SIDE,
  ],
  opening: ({ width }) => ({ from: 0, to: atLeast(1, width) }),
  size: { x: 'width' },
  sill: 'sillHeight',
  solids: doorSolids,
  build({ width, type, style, symbol, hinge, angle, slide, leaves, opened, flip }, env) {
    const w = atLeast(1, width)
    const h = (env.wallThickness ?? LOOSE_WALL) / 2
    const open = clamp(angle, 5, 180)
    // A leaf hinged on the +Y face. `dir` is +1 when it closes towards +X, -1 towards -X.
    const leaf = (hingeX: number, length: number, dir: 1 | -1): Primitive[] => {
      const hingePoint = pt(hingeX, h)
      const closed = dir === 1 ? 0 : 180
      const opened = closed + dir * open
      const tip = arcPoints(hingePoint, length, opened, opened, 1)[0]
      return [line([hingePoint, tip], HEAVY), line(arcPoints(hingePoint, length, closed, opened), THIN)]
    }
    // A leaf hung in front of the +Y face over `x0`-`x1`, a little wider than what it closes, drawn
    // shut, then dashed where it slides to (by `by`), an arrow saying which way.
    const hung = (x0: number, x1: number, by: number): Primitive[] => {
      const over = Math.min(50, w / 10)
      const [a, b] = [x0 === 0 ? -over : x0, x1 === w ? w + over : x1]
      const [near, far] = [h + 10, h + 50]
      const mid = (a + b) / 2
      return [box(a, near, b, far), box(a + by, near, b + by, far, OPEN), ...arrow(mid, mid + by * 0.6, far + 60)]
    }
    // The Thin symbol, traced from 单开门.dxf: the frame sits in the middle of the wall, a
    // notched block at each end, a 40 mm leaf and the dashed 840 mm swing arc.
    if (type === 'Single' && style === 'Thin') {
      const sx = w / 900
      const sy = sx
      const half = h / 2
      const frameW = 60 * sx
      const notchW = 30 * sx
      const notchH = h / 3
      const leafT = 40 * sx
      const leafX = 30 * sx
      const leafBottom = -half
      const leafTipY = leafBottom - 799.0470785361211 * sy

      // A jamb block 60 wide and 120 high in the 240 wall, notched at its top inner corner.
      const frame = (mirror: boolean): Primitive => {
        const x = mirror ? w - 30 * sx : 30 * sx
        const outer = mirror ? w : 0
        const inner = mirror ? w - frameW : frameW
        return outline([
          pt(x, -half),
          pt(outer, -half),
          pt(outer, half),
          pt(inner, half),
          pt(inner, -half + notchH),
          pt(x, -half + notchH),
        ], THIN)
      }

      let moving: Primitive[] = [
        outline([
          pt(leafX, leafBottom),
          pt(leafX + leafT, leafBottom),
          pt(leafX + leafT, leafTipY),
          pt(leafX, leafTipY),
        ], THIN),
      ]

      // The arc's centre is 20 mm inside the wall; its 840 radius ends at the leaf's tip.
      const cx = 30 * sx
      const cy = -h / 6
      const radius = 840 * sy
      const end = (87.2705973632213 * Math.PI) / 180
      const arc: Primitive[] = [
        line(
          Array.from({ length: 49 }, (_, i) => {
            const a = (end * i) / 48
            return pt(cx + radius * Math.cos(a), cy - radius * Math.sin(a))
          }),
          { strokeWidth: 0.5, dash: OPEN },
        ),
      ]
      moving = [...moving, ...arc]
      if (hinge === 'Right') moving = mirrorAlong(moving, w)

      const thin: Primitive[] = [frame(false), frame(true), ...moving]
      return flip ? mirrorAcross(thin) : thin
    }
    // The same thin symbol for two leaves, traced from Door, double swing.dxf: two 840 mm leaves
    // hinged at the jambs, each with its 87.27° dashed swing, meeting at the middle.
    if (type === 'Double' && style === 'Thin') {
      const sx = w / 1680
      const sy = sx
      const half = h / 2
      const frameW = 60 * sx
      const notchH = h / 3
      const leafT = 40 * sx
      // The jamb and the leaf keep their places; only the swing stops where the two meet.
      const leafX = 30 * sx
      const leafBottom = -half
      const leafTipY = leafBottom - 799.0470785361211 * sy
      const frame = (mirror: boolean): Primitive => {
        const x = mirror ? w - 30 * sx : 30 * sx
        const outer = mirror ? w : 0
        const inner = mirror ? w - frameW : frameW
        return outline([
          pt(x, -half),
          pt(outer, -half),
          pt(outer, half),
          pt(inner, half),
          pt(inner, -half + notchH),
          pt(x, -half + notchH),
        ], THIN)
      }
      const left: Primitive[] = [
        outline([pt(leafX, leafBottom), pt(leafX + leafT, leafBottom), pt(leafX + leafT, leafTipY), pt(leafX, leafTipY)], THIN),
      ]
      // The arc starts where the two mirrored arcs meet at the middle of the opening, and ends at
      // the leaf's tip: the jambs and leaves stay where they were, only the arc is cut there.
      const cx = 30 * sx
      const cy = -h / 6
      const radius = 840 * sy
      const end = (87.2705973632213 * Math.PI) / 180
      const start = Math.acos(clamp((w / 2 - cx) / radius, -1, 1))
      left.push(
        line(
          Array.from({ length: 49 }, (_, i) => {
            const a = start + ((end - start) * i) / 48
            return pt(cx + radius * Math.cos(a), cy - radius * Math.sin(a))
          }),
          { strokeWidth: 0.5, dash: OPEN },
        ),
      )
      const thin: Primitive[] = [frame(false), frame(true), ...left, ...mirrorAlong(left, w)]
      return flip ? mirrorAcross(thin) : thin
    }
    // The sliding door traced from 推拉门1.6mx2.6m.dxf: three flat leaves, 2600 wide, one leaf on
    // the near side, the middle on the far side, the last on the near side again, between jambs
    // and the two dashed tracks.
    if (type === 'Sliding' && style === 'Thin') {
      const s = w / 2600
      const jamb = 55 * s
      const rect = (x0: number, y0: number, x1: number, y1: number): Primitive => outline([pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)], THIN)
      const thin: Primitive[] = [
        line([pt(0, -h), pt(0, h)], THIN),
        line([pt(w, -h), pt(w, h)], THIN),
        rect(0, -h * 0.4125, jamb, h * 0.4125),
        rect(w - jamb, -h * 0.4125, w, h * 0.4125),
        rect(55 * s, -h * 0.257, 946 * s, -h * 0.073),
        rect(836 * s, h * 0.073, 1763 * s, h * 0.257),
        rect(1653 * s, -h * 0.257, 2545 * s, -h * 0.073),
        line([pt(0, -h), pt(w, -h)], { ...THIN, dash: OPEN }),
        line([pt(0, h), pt(w, h)], { ...THIN, dash: OPEN }),
      ]
      return flip ? mirrorAcross(thin) : thin
    }
    let prims: Primitive[] = [line([pt(0, -h), pt(w, -h)], THIN), line([pt(0, h), pt(w, h)], THIN)]
    if (type === 'Single') prims.push(...leaf(0, w, 1))
    else if (type === 'Double') prims.push(...leaf(0, w / 2, 1), ...leaf(w, w / 2, -1))
    else if (type === 'Sliding on wall') prims.push(...hung(0, w, w))
    else if (type === 'Double sliding on wall') prims.push(...hung(0, w / 2, -w / 2), ...hung(w / 2, w, w / 2))
    else if (type === 'Pocket') {
      // In the middle of the wall: shut across the opening, and dashed in the wall where it goes.
      const t = Math.min(20, h / 2)
      prims.push(box(0, -t, w, t), box(w, -t, 2 * w, t, OPEN), ...arrow(w * 0.3, w * 0.7, h + 60))
    } else if (type === 'Sliding') {
      // Its frame at each side, and its leaves on two rails, each overlapping the next.
      const frame = Math.min(50, w / 8)
      prims.push(line([pt(frame, -h), pt(frame, h)], THIN), line([pt(w - frame, -h), pt(w - frame, h)], THIN))
      for (const leaf of onRails(w, frame, h, leaves, opened, slide)) prims.push(box(leaf.x0, leaf.y - leaf.thick / 2, leaf.x1, leaf.y + leaf.thick / 2))
    }
    if (type === 'Single' && hinge === 'Right') prims = mirrorAlong(prims, w)
    if (ONE_WAY.includes(type) && slide === 'Left') prims = mirrorAlong(prims, w)
    return flip ? mirrorAcross(prims) : prims
  },
  // Seen from in front: its frame from its sill (the floor, unless it is raised) to its height, the
  // leaves, and a handle on the side that opens, at the height of a handle above the sill.
  front({ width, height, type, hinge, slide, leaves, sillHeight }) {
    const w = atLeast(1, width)
    const bottom = -Math.max(0, Number(sillHeight) || 0) || 0
    const top = bottom - atLeast(1, height)
    let prims: Primitive[] = [outline([pt(0, bottom), pt(w, bottom), pt(w, top), pt(0, top)])]
    const handle = (x: number, toward: 1 | -1) => line([pt(x, bottom - 1000), pt(x + toward * 100, bottom - 1000)], HEAVY)
    // A sliding leaf is pulled by an upright grip.
    const grip = (x: number) => line([pt(x, bottom - 900), pt(x, bottom - 1150)], HEAVY)
    if (type === 'Single') prims.push(hinge === 'Right' ? handle(80, 1) : handle(w - 80, -1))
    else if (type === 'Double') prims.push(line([pt(w / 2, bottom), pt(w / 2, top)], THIN), handle(w / 2 - 80, -1), handle(w / 2 + 80, 1))
    else if (type === 'Double sliding on wall') prims.push(line([pt(w / 2, bottom), pt(w / 2, top)], THIN), grip(w / 2 - 80), grip(w / 2 + 80))
    else if (ONE_WAY.includes(type)) prims.push(grip(80))
    else if (type === 'Sliding') {
      const n = clamp(Math.round(Number(leaves) || LEAVES.min), LEAVES.min, LEAVES.max)
      for (let i = 1; i < n; i++) prims.push(line([pt((w * i) / n, bottom), pt((w * i) / n, top)], THIN))
    }
    if (ONE_WAY.includes(type) && slide === 'Left') prims = mirrorAlong(prims, w)
    return prims
  },
}

/**
 * The kinds of window: 'Casement' and 'Tilt and turn' open on hinges, a leaf for each pane, opened
 * inside (+Y) by their angle (shut, as before 2.2, at 0); 'Fixed' does not open; 'Sliding' has its
 * panes as leaves on two rails, as a glazed sliding door has, which a sill at the floor makes one.
 */
const WINDOW_TYPES = [...HINGED_WINDOW, 'Fixed', 'Sliding']

export const windowKind: ParametricKind = {
  kind: 'arch.window',
  category: 'architecture',
  label: 'Window',
  description: 'Place it on a wall: it cuts the opening and follows the wall. The sill marks the outside.',
  params: [
    { ...WIDTH, default: 1200, defaultOf: ({ style }) => (style === 'Standard' ? 1200 : style === 'Thin 2' ? 2399.5 : 1800) },
    { key: 'style', label: 'Style', type: 'string', default: 'Thin', options: ['Standard', 'Thin', 'Thin 2'] },
    { key: 'type', label: 'Opening', type: 'string', default: 'Casement', options: WINDOW_TYPES },
    { key: 'panes', label: 'Panes', type: 'number', default: 2 },
    { key: 'glazing', label: 'Glazing', type: 'string', default: 'Double', options: ['Single', 'Double', 'Triple'] },
    HEIGHT(1250),
    { key: 'sill', label: 'Sill depth', type: 'number', default: 50, unit: 'length' },
    { key: 'sillHeight', label: 'Sill height', type: 'number', default: 900, unit: 'length' },
    { key: 'angle', label: 'Open angle', type: 'number', default: 0, unit: 'angle', shown: ({ type }) => HINGED_WINDOW.includes(type) },
    // Which side the pane left over is hinged on, when they are an odd number: the others open in pairs.
    { key: 'hinge', label: 'Hinge', type: 'string', default: 'Left', options: ['Left', 'Right'], shown: ({ type, panes }) => HINGED_WINDOW.includes(type) && count(panes) % 2 === 1 },
    OPENED(({ type }) => type === 'Sliding'),
    SLIDES_TO(({ type }) => type === 'Sliding'),
    OTHER_SIDE,
  ],
  opening: ({ width }) => ({ from: 0, to: atLeast(1, width) }),
  size: { x: 'width' },
  sill: 'sillHeight',
  solids: windowSolids,
  build({ width, style, panes, glazing, sill, type, angle, hinge, opened, slide, flip }, env) {
    const w = atLeast(1, width)
    const h = (env.wallThickness ?? LOOSE_WALL) / 2
    const frame = Math.min(50, w / 4)
    // The wider casement traced from window平开2.dxf, its entities at their own places: the two
    // stepped frame profiles, four long lines and the two sashes that meet in the middle.
    if (style === 'Thin 2') {
      const s = w / 2399.5
      const at = (x: number, y: number) => pt(x * s, y * s)
      const prims: Primitive[] = [
        line([at(0, 46), at(0, -44), at(120, -44), at(120, -34), at(140, -34), at(140, -14), at(120, -14), at(120, 1), at(140, 1), at(140, 36), at(120, 36), at(120, 46), at(0, 46)], THIN),
        line([at(2399.5, -44), at(2399.5, 46), at(2279.5, 46), at(2279.5, 36), at(2259.5, 36), at(2259.5, 16), at(2279.5, 16), at(2279.5, 1), at(2259.5, 1), at(2259.5, -34), at(2279.5, -34), at(2279.5, -44), at(2399.5, -44)], THIN),
        line([at(2279.5, -44), at(120, -44)], THIN),
        line([at(140, -34), at(2259.5, -34)], THIN),
        line([at(2279.5, 46), at(120, 46)], THIN),
        line([at(140, 36), at(2259.5, 36)], THIN),
        line([at(140, 1), at(862.5, 1)], THIN),
        line([at(862.5, 1), at(862.5, -14)], THIN),
        line([at(140, -14), at(862.5, -14)], THIN),
        line([at(2259.5, 16), at(847, 16)], THIN),
        line([at(847, 16), at(847, 1)], THIN),
        line([at(847, 1), at(2259.5, 1)], THIN),
      ]
      return flip ? mirrorAcross(prims) : prims
    }
    // The casement window traced from window平开窗.dxf, its entities at their own places: the
    // stepped frame profiles at the ends, the inner frame and the solid lines across the panes.
    if (style === 'Thin') {
      const s = w / 1799.5
      const at = (x: number, y: number) => pt(x * s, y * s)
      const left: Primitive[] = [
        line([at(80, 30.75), at(80, 45.75), at(0, 45.75), at(0, -43.75), at(60, -43.75), at(60, -28.75), at(70, -28.75)], THIN),
        line([at(10, 45.75), at(70, 45.75)], THIN),
        line([at(70, 30.75), at(70, -28.75)], THIN),
        line([at(70, 30.75), at(80, 30.75)], THIN),
        line([at(70, -28.75), at(130, -28.75), at(130, 30.75)], THIN),
        line([at(70, 30.75), at(130, 30.75)], THIN),
      ]
      const prims: Primitive[] = [
        ...left,
        ...mirrorAlong(left, w),
        // Every line of this symbol is solid: the pane line across the middle, and the two long
        // lines along the top and bottom of the frame.
        line([at(130, 1), at(1669.5, 1)], THIN),
        line([at(80, 45.75), at(1719.5, 45.75)], THIN),
        line([at(60, -43.75), at(1739.5, -43.75)], THIN),
      ]
      return flip ? mirrorAcross(prims) : prims
    }
    const prims: Primitive[] = [line([pt(0, -h), pt(w, -h)]), line([pt(0, h), pt(w, h)]), line([pt(frame, -h), pt(frame, h)], THIN), line([pt(w - frame, -h), pt(w - frame, h)], THIN)]
    if (type === 'Sliding') {
      // Its leaves on two rails, each overlapping the next, as a glazed sliding door's.
      for (const leaf of onRails(w, frame, h, panes, opened, slide)) prims.push(box(leaf.x0, leaf.y - leaf.thick / 2, leaf.x1, leaf.y + leaf.thick / 2))
    } else {
      // A line for each pane of glass, evenly across the middle of the wall.
      const gap = Math.min(h * 0.3, 25)
      const glass = glazing === 'Triple' ? [-gap, 0, gap] : glazing === 'Double' ? [-gap, gap] : [0]
      prims.push(...glass.map((y) => line([pt(frame, y), pt(w - frame, y)], THIN)))
      const n = count(panes)
      const each = (w - 2 * frame) / n
      for (let i = 1; i < n; i++) {
        const x = frame + ((w - 2 * frame) * i) / n
        prims.push(line([pt(x, -h), pt(x, h)], THIN))
      }
      // Opened, each leaf swung inside from its hinge, on the inner side of its frame, and the arc it goes along.
      const open = HINGED_WINDOW.includes(type) ? clamp(Number(angle) || 0, 0, 180) : 0
      if (open > 0) {
        const y = Math.min(WINDOW_FRAME, 2 * h) / 2
        for (let i = 0; i < n; i++) {
          const right = hingedRight(i, n, hinge)
          const hingePoint = pt(frame + ((w - 2 * frame) * (right ? i + 1 : i)) / n, y)
          const [shut, swung] = right ? [180, 180 - open] : [0, open]
          const tip = arcPoints(hingePoint, each, swung, swung, 1)[0]
          prims.push(line([hingePoint, tip]), line(arcPoints(hingePoint, each, shut, swung), THIN))
        }
      }
    }
    if (sill > 0) prims.push(outline([pt(-30, -h), pt(w + 30, -h), pt(w + 30, -h - sill), pt(-30, -h - sill)], THIN))
    return flip ? mirrorAcross(prims) : prims
  },
  // Seen from in front: from its sill height up, its frame, and a line between each pane, or each leaf of a sliding one.
  front({ width, height, panes, sillHeight, type }) {
    const w = atLeast(1, width)
    const bottom = -Math.max(0, Number(sillHeight) || 0) || 0
    const top = bottom - atLeast(1, height)
    const frame = Math.min(50, w / 4)
    const prims: Primitive[] = [outline([pt(0, bottom), pt(w, bottom), pt(w, top), pt(0, top)]), outline([pt(frame, bottom - frame), pt(w - frame, bottom - frame), pt(w - frame, top + frame), pt(frame, top + frame)], THIN)]
    const n = type === 'Sliding' ? clamp(count(panes), LEAVES.min, LEAVES.max) : count(panes)
    for (let i = 1; i < n; i++) {
      const x = frame + ((w - 2 * frame) * i) / n
      prims.push(line([pt(x, bottom - frame), pt(x, top + frame)], THIN))
    }
    return prims
  },
}
