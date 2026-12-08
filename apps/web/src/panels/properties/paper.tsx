import { componentsOf, layersOf, paperRescaled, sheetContentOf, sheetContentOps, DEFAULT_PAPER_SCALE, PAPER_FORMATS, PAPER_SERIES, paperFormat, paperSize, type Node, type NodeOf, type Op, titleBlockHidden, titleBlockValues, type TitleField } from '@opencalque/core'
import { openComponent } from '../../actions'
import { ColorChoice } from '../../ColorChoice'
import { msg, t } from '../../i18n'
import { setPrefs, usePrefs } from '../../prefs'
import { layerLabel } from '../../layers'
import { apply, useStore } from '../../store'
import { Field, Section, YesNo } from '../../ui'
import type { Update } from './FieldRow'
import { Select } from '../../Select'

/* A paper in the Properties panel: its format and scale (under Geometry), its title block, and what is on every sheet, each in its section. */

const UNITS = [
  { value: 'mm', label: 'mm' },
  { value: 'cm', label: 'cm' },
  { value: 'm', label: 'm' },
  { value: 'in', label: 'in' },
  { value: 'ft', label: 'ft' },
  { value: 'ft-in', label: 'ft and in' },
]

/** The paper as a canvas: its name, layer, how it is drawn, its grid, background and units. */
export function PaperCanvas({ page, title }: { page: NodeOf<'page'>; title?: string }) {
  const doc = useStore((s) => s.doc)
  const active = useStore((s) => s.activeLayer)
  const unit = usePrefs((p) => p.unit)
  const view = page.view ?? {}
  const set = (patch: Record<string, unknown>) => {
    const next: Record<string, unknown> = { ...view, ...patch }
    for (const [key, value] of Object.entries(next)) if (value === null || value === undefined) delete next[key]
    apply([{ op: 'update_node', id: page.id, patch: { view: Object.keys(next).length > 0 ? next : null } }])
  }
  return (
    <Section title={title ?? t('Paper canvas')}>
      <Field label={t('Name')} value={page.name ?? ''} optional onCommit={(name?: string) => apply([{ op: 'update_node', id: page.id, patch: { name: name?.trim() || null } }])} />
      <label className="field">
        <span>{t('Active layer')}</span>
        <Select value={active} options={layersOf(doc).map((layer) => ({ value: layer.id, label: layerLabel(layer) }))} onChange={(id) => useStore.setState({ activeLayer: id })} />
      </label>
      <label className="field">
        <span>{t('Display')}</span>
        <Select
          value={view.display ?? 'default'}
          options={[
            { value: 'default', label: t('Default') },
            { value: 'wireframe', label: t('Wireframe') },
          ]}
          onChange={(display) => set({ display: display === 'default' ? null : display })}
        />
      </label>
      <label className="field">
        <span>{t('Color mode')}</span>
        <Select
          value={view.colorMode ?? 'layers'}
          options={[
            { value: 'layers', label: t('Layers') },
            { value: 'walls', label: t('Walls') },
          ]}
          onChange={(colorMode) => set({ colorMode: colorMode === 'layers' ? null : colorMode })}
        />
      </label>
      <div className="field">
        <span>{t('Grid')}</span>
        <YesNo value={view.grid !== false} label={t('Grid')} onChange={(grid) => set({ grid })} />
      </div>
      <div className="field">
        <span>{t('View borders')}</span>
        <YesNo value={view.viewBorders !== false} label={t('View borders')} onChange={(viewBorders) => set({ viewBorders })} />
      </div>
      <Field label={t('Stroke scale')} numeric value={view.strokeScale ?? 1} min={0.1} step={0.1} onCommit={(strokeScale: number) => set({ strokeScale: strokeScale === 1 ? null : strokeScale })} />
      <label className="field">
        <span>{t('Outside colour')}</span>
        <ColorChoice stored={view.background} fallback="#ffffff" unset={t('from theme')} commit={(color) => set({ background: (color as string | undefined) ?? null })} />
      </label>
      <label className="field">
        <span>{t('Paper colour')}</span>
        <ColorChoice stored={view.paperFill} fallback="#ffffff" unset={t('white')} commit={(color) => set({ paperFill: (color as string | undefined) ?? null })} />
      </label>
      <label className="field">
        <span>{t('Unit')}</span>
        <Select value={unit} options={UNITS.map((one) => ({ value: one.value, label: t(one.label) }))} onChange={(next) => setPrefs({ unit: next as typeof unit })} />
      </label>
      <p className="hint">{t('These set the paper itself, not the theme.')} {t('Model properties')}</p>
    </Section>
  )
}

/** What each entry of a title block is called. */
const TITLE_NAMES: Record<TitleField, string> = {
  project: msg('Project'),
  client: msg('Client'),
  address: msg('Address'),
  sheet: msg('Sheet'),
  page: msg('Page'),
  author: msg('Author'),
  scale: msg('Scale'),
  format: msg('Format'),
  date: msg('Date'),
  number: msg('Sheet no.'),
  revisions: msg('Revisions'),
}

/** The entries said once for the whole drawing, and those typed for one sheet; the others are read from the sheet itself. */
const DRAWING_ENTRIES: TitleField[] = ['project', 'client', 'address', 'author']

const SHEET_ENTRIES: TitleField[] = ['sheet', 'page', 'scale', 'format', 'date', 'number', 'revisions']

/**
 * The entries of a paper's title block: a tick for each says whether this sheet shows it, and an
 * entry with nothing in it takes no room whatever its tick. Project, client, address and author
 * belong to the drawing and are the same on all its sheets; date and number belong to the sheet;
 * its name, its page, its scale and its format are read from the sheet as it is.
 */
function TitleBlockEntries({ node }: { node: Extract<Node, { type: 'paper' }> }) {
  const doc = useStore((s) => s.doc)
  const values = titleBlockValues(node, doc)
  const hidden = titleBlockHidden(node)
  const block = node.titleBlock ?? {}
  const setBlock = (next: Record<string, unknown>) => ({ op: 'update_node', id: node.id, patch: { titleBlock: next } }) as Op
  const without = (key: string) => {
    const { [key]: _, ...rest } = block as Record<string, unknown>
    return rest
  }
  const show = (field: TitleField, on: boolean) => apply([setBlock({ ...block, hide: on ? hidden.filter((other) => other !== field) : [...hidden, field] })])
  const write = (field: TitleField, text: string) => {
    const value = text.trim()
    if (DRAWING_ENTRIES.includes(field)) {
      // Said for the drawing; what an older file kept on this one sheet gives way to it.
      apply([{ op: 'set_document', info: { [field]: value || null } }, ...(field in block ? [setBlock(without(field))] : [])])
    } else apply([setBlock(value ? { ...block, [field]: value } : without(field))])
  }
  // What is typed, as against what is shown: fields such as {date} stay as written here.
  const written = (field: TitleField) => ((block as Record<string, unknown>)[field] as string | undefined) ?? (doc.info as Record<string, string> | undefined)?.[field] ?? ''
  const typed = (field: TitleField) => DRAWING_ENTRIES.includes(field) || field === 'date' || field === 'number' || field === 'revisions'
  // Only the strip lists revisions; the drawing says whether its sheets have it.
  const strip = doc.settings?.titleBlock?.layout === 'strip'
  const placeholder: Partial<Record<TitleField, string>> = { project: doc.name, date: '{date}', number: '{page-number} / {pages}' }

  const row = (field: TitleField) => (
    <div key={field} className={`title-entry${hidden.includes(field) ? ' off' : ''}`}>
      <YesNo value={!hidden.includes(field)} title={t('Show it on this sheet')} label={t(TITLE_NAMES[field])} onChange={(on) => show(field, on)} />
      <span>{t(TITLE_NAMES[field])}</span>
      {typed(field) ? (
        field === 'address' || field === 'revisions' ? (
          <textarea key={`${node.id} ${written(field)}`} rows={2} title={field === 'revisions' ? t('One revision per line: its mark, its date and what changed, separated by |.') : undefined} defaultValue={written(field)} onBlur={(e) => e.target.value.trim() !== written(field) && write(field, e.target.value)} />
        ) : (
          <input
            key={`${node.id} ${written(field)}`}
            defaultValue={written(field)}
            placeholder={placeholder[field]}
            title={field === 'date' || field === 'number' ? t('An entry left empty takes no room in the block. Write {date} for the day’s date, {page-number} and {pages} for the page and how many there are.') : undefined}
            onBlur={(e) => e.target.value.trim() !== written(field) && write(field, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        )
      ) : (
        <em className={values[field] ? '' : 'faint'}>{values[field] || t('none')}</em>
      )}
    </div>
  )
  return (
    <>
      <h4 className="title-heading">{t('For the whole drawing')}</h4>
      {DRAWING_ENTRIES.map(row)}
      <h4 className="title-heading">{t('For this sheet')}</h4>
      {SHEET_ENTRIES.filter((field) => strip || field !== 'revisions').map(row)}
    </>
  )
}

/**
 * The sheet a paper stands for, under Geometry after where it lies: a standard format or a custom
 * size, which way up, and at what drawing scale (the N of 1:N, dragged with Alt as any number).
 */
export function PaperFormat({ node, update }: { node: Extract<Node, { type: 'paper' }>; update: Update }) {
  const scale = node.scale ?? DEFAULT_PAPER_SCALE
  const format = paperFormat(node)
  const landscape = node.width > node.height
  const resize = (name: string, lying: boolean, at: number) => {
    const size = paperSize(name, lying, at)
    // The sheet keeps its middle, so that what it frames stays in the middle of it.
    update(() => (size ? { ...size, x: node.x + (node.width - size.width) / 2, y: node.y + (node.height - size.height) / 2, scale: at } : { scale: at }))
  }
  const doc = useStore((s) => s.doc)
  const frames = componentsOf(doc).filter((component) => component.name === '图框')
  const current = node.frameComponent ? doc.nodes[node.frameComponent] : undefined
  const frame = current?.type === 'component' ? `frame:${current.id}` : node.titleBlock ? 'generic' : 'none'
  const setFrame = (style: string) => {
    if (style === 'none') return update(() => ({ frameComponent: null, titleBlock: null }))
    const size = paperSize('A3', true, 1)
    if (!size) return
    if (style.startsWith('frame:')) {
      const component = doc.nodes[style.slice('frame:'.length)]
      if (component?.type !== 'component') return
      return update(() => ({
        ...size,
        x: node.x + (node.width - size.width) / 2,
        y: node.y + (node.height - size.height) / 2,
        scale: 1,
        titleBlock: null,
        frameComponent: component.id,
      }))
    }
    update(() => ({
      ...size,
      x: node.x + (node.width - size.width) / 2,
      y: node.y + (node.height - size.height) / 2,
      scale: 1,
      frameComponent: null,
      titleBlock: {},
    }))
  }
  return (
    <>
      <label className="field">
        <span>{t('Frame style')}</span>
        <Select
          value={frame}
          onChange={setFrame}
          options={[
            { value: 'none', label: t('None') },
            { value: 'generic', label: t('Generic A3') },
            ...frames.map((component) => ({ value: `frame:${component.id}`, label: `${t('A3 company frame')} · ${component.name}` })),
          ]}
        />
      </label>
      {current?.type === 'component' ? (
        <button type="button" className="text-button" onClick={() => setFrame(`frame:${current.id}`)}>
          {t('Apply the current frame again')}
        </button>
      ) : null}
      <label className="field">
        <span>{t('Format')}</span>
        <Select
          value={format?.name ?? ''}
          placeholder={t('Custom')}
          onChange={(name) => resize(name, landscape, scale)}
          options={PAPER_SERIES.map((series) => ({ group: series, options: PAPER_FORMATS.filter((f) => f.series === series).map((f) => ({ value: f.name, label: f.name })) }))}
        />
      </label>
      <label className="field">
        <span>{t('Direction')}</span>
        <Select
          value={landscape ? 'landscape' : 'portrait'}
          onChange={(way) => update(() => ((way === 'landscape') === landscape ? {} : { width: node.height, height: node.width }))}
          options={[
            { value: 'portrait', label: t('Upright') },
            { value: 'landscape', label: t('Lying') },
          ]}
        />
      </label>
      {/* Changing the scale keeps the sheet the sheet it is, as pulling a corner does: it covers more or less of the drawing. */}
      <Field label={t('Scale')} numeric prefix="1:" min={1} value={scale} note={t('Pulling a corner of the paper changes its scale too, or its size with Alt.')} onCommit={(v) => v > 0 && update(() => paperRescaled(node, v))} />
    </>
  )
}

/** Whether this sheet has a title block, and what it says: its own section. */
export function PaperTitleBlock({ node, update }: { node: Extract<Node, { type: 'paper' }>; update: Update }) {
  return (
    <>
      <div className="field">
        <span>{t('On this sheet')}</span>
        <YesNo value={node.titleBlock !== undefined} label={t('Title block')} onChange={(on) => update(() => ({ titleBlock: on ? {} : null }))} />
      </div>
      {node.titleBlock && <TitleBlockEntries node={node} />}
    </>
  )
}

/** What shows on every sheet of the drawing (a title, a logo, a north arrow): whether this one shows it, and where it is drawn. */
export function EverySheet({ node, update }: { node: Extract<Node, { type: 'paper' }>; update: Update }) {
  const doc = useStore((s) => s.doc)
  const common = sheetContentOf(doc)
  const about = t('What is drawn there shows on every sheet of the drawing: a title, a logo, a north arrow. It is drawn once, in millimetres of paper, and each sheet shows it at its own scale, each thing in the corner of the sheet it was drawn nearest to. In its texts, fields such as {sheet}, {scale} or {page} say each sheet’s own.')
  // What is on every sheet starts empty, on a sheet the size of this one, and is opened to be drawn.
  const start = () => {
    const at = node.scale ?? DEFAULT_PAPER_SCALE
    const { ops, id } = sheetContentOps({ width: node.width / at, height: node.height / at }, t('On every sheet'))
    if (apply(ops)) openComponent(id)
  }
  return common ? (
    <>
      <div className="field">
        <span>{t('On this sheet')}</span>
        <YesNo value={!node.plain} label={t('Show it here')} onChange={(on) => update(() => ({ plain: on ? null : true }))} />
      </div>
      <button className="text-button" title={about} onClick={() => openComponent(common.id)}>
        {t('Edit what is on every sheet…')}
      </button>
    </>
  ) : (
    <button className="text-button" title={about} onClick={start}>
      {t('Draw something for every sheet…')}
    </button>
  )
}
