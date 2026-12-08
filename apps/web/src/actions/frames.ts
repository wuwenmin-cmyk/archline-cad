import { componentsOf, type Op } from '@opencalque/core'
import { t } from '../i18n'
import { apply, useStore } from '../store'
import { toast } from '../windows'

/**
 * Removes frame components no sheet refers to. A frame still bound to a paper, or used by an
 * instance, is kept; this only clears the leftovers of earlier imports.
 */
export function cleanupUnusedFrames(): void {
  const { doc } = useStore.getState()
  const used = new Set(
    Object.values(doc.nodes)
      .filter((node) => node.type === 'paper' && node.frameComponent)
      .map((node) => (node.type === 'paper' ? node.frameComponent : undefined))
      .filter((id): id is string => Boolean(id)),
  )
  const unused = componentsOf(doc).filter((component) => /图框|frame/i.test(component.name ?? '') && !used.has(component.id))
  if (unused.length === 0) {
    toast(t('There are no unused frame components.'))
    return
  }
  const names = unused.map((component) => component.name || component.id).join('\n')
  if (!window.confirm(t('Delete these unused frame components and their instances?\n\n{names}', { names }))) return
  const ops: Op[] = unused.map((component) => ({ op: 'remove_node', id: component.id }))
  if (apply(ops)) toast(t('Removed {n} unused frame components.', { n: unused.length }))
}

/**
 * Clears every frame binding and deletes every frame component, the selected one too. It is for
 * starting the frame library again from one known component, not for tidying a working drawing.
 */
export function resetAllFrames(): void {
  const { doc } = useStore.getState()
  const frames = componentsOf(doc).filter((component) => /图框|frame/i.test(component.name ?? ''))
  if (frames.length === 0) {
    toast(t('There are no frame components.'))
    return
  }
  if (!window.confirm(t('Delete every frame component ({n}) and clear the frame from every sheet?', { n: frames.length }))) return
  const papers = Object.values(doc.nodes).filter((node) => node.type === 'paper')
  const ops: Op[] = [
    ...papers.map((paper): Op => ({ op: 'update_node', id: paper.id, patch: { frameComponent: null, titleBlock: null } })),
    ...frames.map((component): Op => ({ op: 'remove_node', id: component.id })),
  ]
  if (apply(ops)) toast(t('Removed every frame component and cleared the sheets.'))
}
