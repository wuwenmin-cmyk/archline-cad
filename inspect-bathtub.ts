import fs from 'node:fs'
import {
  Registry,
  applyOps,
  boundsOf,
  createDocument,
  dxfOps,
  nodePrimitives,
  type Document,
  type Node,
} from '@opencalque/core'

const path = String.raw`C:\Users\81344\OneDrive\Desktop\web-learn\浴缸1.dxf`
const text = fs.readFileSync(path, 'utf8')
const registry = new Registry()
const doc = createDocument('浴缸三视图')
const result = dxfOps(doc, 'page_1', text)
const next = applyOps(doc, result.ops)
const nodes = Object.values(next.nodes).filter((n): n is Node => n.parent !== null)
const ctx = { doc: next, registry, depth: 0 }
const boxes = nodes.map((node) => {
  const b = boundsOf(nodePrimitives(node, ctx))
  return { node, b }
})
for (const { node, b } of boxes) console.log(node.type, node.id, b && [b.minX, b.minY, b.maxX, b.maxY])
console.log('nodes', nodes.length)
