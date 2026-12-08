import { layersOf, type NodeOf } from '@opencalque/core'
import { t } from '../../i18n'
import { layerLabel } from '../../layers'
import { apply, useStore } from '../../store'
import { ColorChoice } from '../../ColorChoice'
import { Select } from '../../Select'
import { Field, Section, YesNo } from '../../ui'

/** The drawing area of the model space: its name, layer, background and grid, apart from the theme. */
export function ModelSpace({ page }: { page: NodeOf<'page'> }) {
  const doc = useStore((s) => s.doc)
  const active = useStore((s) => s.activeLayer)
  const view = page.view ?? {}
  const set = (patch: Record<string, unknown>) => {
    const next: Record<string, unknown> = { ...view, ...patch }
    for (const [key, value] of Object.entries(next)) if (value === null || value === undefined) delete next[key]
    apply([{ op: 'update_node', id: page.id, patch: { view: Object.keys(next).length > 0 ? next : null } }])
  }
  return (
    <Section title={t('Model space')}>
      <Field label={t('Name')} value={page.name ?? ''} optional onCommit={(name?: string) => apply([{ op: 'update_node', id: page.id, patch: { name: name?.trim() || null } }])} />
      <label className="field">
        <span>{t('Active layer')}</span>
        <Select
          value={active}
          options={layersOf(doc).map((layer) => ({ value: layer.id, label: layerLabel(layer) }))}
          onChange={(id) => useStore.setState({ activeLayer: id })}
        />
      </label>
      <label className="field">
        <span>{t('Background')}</span>
        <ColorChoice stored={view.background} fallback="#ffffff" unset={t('from theme')} commit={(color) => set({ background: (color as string | undefined) ?? null })} />
      </label>
      <label className="field">
        <span>{t('Grid')}</span>
        <YesNo value={view.grid !== false} label={t('Grid')} onChange={(grid) => set({ grid })} />
      </label>
      <p className="hint">{t('The theme changes the panels; this drawing area keeps its own colours.')}</p>
    </Section>
  )
}
