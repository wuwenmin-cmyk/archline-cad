import { setTextMeasurer } from '@opencalque/core'

/** The same stack the canvas draws with, so a measured text and a drawn text have one width. */
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

/**
 * The core cannot measure a font without a DOM. Give it one canvas, set to the very font the
 * canvas draws with, so picking and the selection box use real glyph widths rather than an estimate.
 */
export function installTextMetrics(): void {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  setTextMeasurer((text, size, font, bold) => {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${font ?? FONT}`
    return Math.max(...text.split('\n').map((line) => ctx.measureText(line).width))
  })
  // A font that arrives after the first paint changes the width: measure again when it is ready.
  void document.fonts?.ready.then(() => {
    setTextMeasurer((text, size, font, bold) => {
      ctx.font = `${bold ? 'bold ' : ''}${size}px ${font ?? FONT}`
      return Math.max(...text.split('\n').map((line) => ctx.measureText(line).width))
    })
  })
}
