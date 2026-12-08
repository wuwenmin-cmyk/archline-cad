import { t } from '../../i18n'
import { commit, preview } from '../../store'
import type { GestureOf } from '../gesture'
import type { Move, Release } from '../runtime'

/** Dragging inside a layout viewport moves the model under it, without moving the viewport or the model. */
export const viewportMove: Move<'viewport'> = (_c, g, _e, _at, world, out) => {
  const k = 1 / (g.node.scale ?? 50)
  const centerX = g.center.x - (world.x - g.start.x) * k
  const centerY = g.center.y - (world.y - g.start.y) * k
  out.previewed = preview([{ op: 'update_node', id: g.node.id, patch: { centerX, centerY } }])
  out.status = t('Move the viewport view')
}

export const viewportUp: Release<'viewport'> = (c) => {
  commit()
  c.gesture = { kind: 'idle' }
  c.setOverlay({})
}
