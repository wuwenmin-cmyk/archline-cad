import { useState } from 'react'
import { buildScene, layersOf, pagesOf, sceneBounds, type NodeOf } from '@opencalque/core'
import { registry } from '../../extensions'
import { t } from '../../i18n'
import { showPage } from '../../navigation'
import { apply, useStore } from '../../store'
import { sendViewToLayout } from '../../actions'
import { YesNo } from '../../ui'
import { toast } from '../../windows'
import { Select } from '../../Select'
import { Field } from '../../ui'

/**
 * What a viewport is: the canvas it shows, fitting that canvas in it, going to that canvas, and
 * whether its scale is written under it.
 */
export function ViewportView({ node }: { node: NodeOf<'viewport'> }) {
  const doc = useStore((s) => s.doc)
  const pages = pagesOf(doc).filter((page) => !page.layout)
  const layouts = pagesOf(doc).filter((page) => page.layout)
  const [target, setTarget] = useState('')
  const model = node.model ?? pages[0]?.id ?? ''
  const fit = () => {
    const source = pages.find((page) => page.id === model)
    if (!source) return toast(t('This viewport has no model page to show.'))
    const bounds = sceneBounds(buildScene(doc, source.id, registry))
    if (!bounds) return toast(t('The model draws nothing to fit in this viewport.'))
    const width = Math.max(1, bounds.maxX - bounds.minX)
    const height = Math.max(1, bounds.maxY - bounds.minY)
    const scale = Math.max(width / Math.max(1, node.width * 0.9), height / Math.max(1, node.height * 0.9))
    apply([{ op: 'update_node', id: node.id, patch: { centerX: (bounds.minX + bounds.maxX) / 2, centerY: (bounds.minY + bounds.maxY) / 2, scale: Math.max(1, Math.ceil(scale)) } }])
  }
  return (
    <>
      <label className="field">
        <span>{t('Canvas')}</span>
        <Select
          value={model}
          options={pages.map((page) => ({ value: page.id, label: page.name || t('Page {n}', { n: 1 }) }))}
          onChange={(next) => apply([{ op: 'update_node', id: node.id, patch: { model: next } }])}
        />
      </label>
      <Field
        label={t('Scale')}
        numeric
        prefix="1:"
        min={1}
        value={node.scale ?? 50}
        note={t('The viewport can be resized without changing this scale.')}
        onCommit={(scale: number) => scale > 0 && apply([{ op: 'update_node', id: node.id, patch: { scale } }])}
      />
      <div className="field">
        <span>{t('Scale label')}</span>
        <YesNo value={node.showScale ?? false} onChange={(showScale) => apply([{ op: 'update_node', id: node.id, patch: { showScale } }])} label={t('Write the scale under the view')} />
      </div>
      {layouts.length > 0 && (
        <label className="field">
          <span>{t('Send to layout')}</span>
          <Select
            value={target}
            placeholder={t('Choose a layout')}
            options={layouts.map((layout, index) => ({ value: layout.id, label: layout.name || t('Layout {n}', { n: index + 1 }) }))}
            onChange={(id) => {
              setTarget(id)
              sendViewToLayout(id)
            }}
          />
        </label>
      )}
      <div className="viewport-view-actions">
        <button type="button" className="text-button" onClick={fit}>
          {t('Fit the model in this viewport')}
        </button>
        <button type="button" className="text-button" onClick={() => showPage(model)} disabled={!model}>
          {t('Go to the canvas')}
        </button>
      </div>
    </>
  )
}

/** Which of the drawing's layers one viewport shows: each viewport can leave different ones out. */
export function ViewportLayers({ node }: { node: NodeOf<'viewport'> }) {
  const doc = useStore((s) => s.doc)
  const hidden = new Set(node.hiddenLayers ?? [])
  const set = (layer: string, shown: boolean) => {
    const next = new Set(hidden)
    if (shown) next.delete(layer)
    else next.add(layer)
    apply([{ op: 'update_node', id: node.id, patch: { hiddenLayers: next.size > 0 ? [...next] : null } }])
  }
  return (
    <>
      <p className="hint">{t('Layers this viewport leaves out; the drawing itself keeps them.')}</p>
      <div className="viewport-layers">
        {layersOf(doc).map((layer) => (
          <label key={layer.id} className="viewport-layer">
            <input type="checkbox" checked={!hidden.has(layer.id)} onChange={(e) => set(layer.id, e.target.checked)} />
            <span>{layer.name}</span>
          </label>
        ))}
      </div>
    </>
  )
}
