import type { ParametricKind, Primitive } from '@opencalque/core'
import { atLeast, circle, outline, pt, THIN } from './shared'

/** The least a column may be, in millimetres: smaller than this is a line, not a column. */
const LEAST = 100
const DEFAULT_HEIGHT = 3000

const columnHeight = (props: Record<string, any>) => atLeast(LEAST, Number(props.height) || DEFAULT_HEIGHT)
const rectSize = (props: Record<string, any>) => ({
  width: atLeast(LEAST, Number(props.width) || 400),
  depth: atLeast(LEAST, Number(props.depth) || 400),
})
const roundSize = (props: Record<string, any>) => atLeast(LEAST, Number(props.diameter) || 400)
const filled = (prim: Primitive): Primitive => ({ ...prim, fill: '#ffffff', ...THIN })

/**
 * A structural column, placed by its centre. Its section is rectangular or round, and it carries
 * the width and depth (or the diameter) and the height a schedule counts it by. Its plan is drawn
 * about the insertion point; the node's own rotation turns it.
 */
export const column: ParametricKind = {
  kind: 'arch.column',
  label: 'Structural column',
  category: 'structure',
  description: 'A structural column placed by its centre. Choose a rectangular or round section, and set its size and height in Properties.',
  params: [
    { key: 'shape', label: 'Column section', type: 'string', default: 'Rectangular', options: ['Rectangular', 'Round'] },
    { key: 'width', label: 'Width', type: 'number', default: 400, unit: 'length', shown: (props) => props.shape !== 'Round' },
    { key: 'depth', label: 'Depth', type: 'number', default: 400, unit: 'length', shown: (props) => props.shape !== 'Round' },
    { key: 'diameter', label: 'Diameter', type: 'number', default: 400, unit: 'length', shown: (props) => props.shape === 'Round' },
    { key: 'height', label: 'Height', type: 'number', default: DEFAULT_HEIGHT, unit: 'length' },
  ],
  box: {
    bounds: (props) => {
      if (props.shape === 'Round') {
        const r = roundSize(props) / 2
        return { left: -r, top: -r, right: r, bottom: r }
      }
      const { width, depth } = rectSize(props)
      return { left: -width / 2, top: -depth / 2, right: width / 2, bottom: depth / 2 }
    },
    resize: (props, size) => {
      if (props.shape === 'Round') return size.width === undefined ? {} : { diameter: Math.round(atLeast(LEAST, size.width)) }
      return {
        ...(size.width === undefined ? {} : { width: Math.round(atLeast(LEAST, size.width)) }),
        ...(size.height === undefined ? {} : { depth: Math.round(atLeast(LEAST, size.height)) }),
      }
    },
  },
  height: columnHeight,
  build(props) {
    if (props.shape === 'Round') return [filled(circle(0, 0, roundSize(props) / 2))]
    const { width, depth } = rectSize(props)
    return [
      filled(
        outline([
          pt(-width / 2, -depth / 2),
          pt(width / 2, -depth / 2),
          pt(width / 2, depth / 2),
          pt(-width / 2, depth / 2),
        ]),
      ),
    ]
  },
  front(props) {
    const h = columnHeight(props)
    if (props.shape === 'Round') {
      const r = roundSize(props) / 2
      return [outline([pt(-r, -h), pt(r, -h), pt(r, 0), pt(-r, 0)])]
    }
    const { width } = rectSize(props)
    return [outline([pt(-width / 2, -h), pt(width / 2, -h), pt(width / 2, 0), pt(-width / 2, 0)])]
  },
  side(props) {
    const h = columnHeight(props)
    if (props.shape === 'Round') {
      const r = roundSize(props) / 2
      return [outline([pt(-r, -h), pt(r, -h), pt(r, 0), pt(-r, 0)])]
    }
    const { depth } = rectSize(props)
    return [outline([pt(-depth / 2, -h), pt(depth / 2, -h), pt(depth / 2, 0), pt(-depth / 2, 0)])]
  },
}
