import { applyOps, dimensionStylePatch, newDimensionStyle, styledDimension, type Document, type NodeOf, type Node, type Op, newId } from '@opencalque/core'
import { showPanel } from '../../dock'
import { t } from '../../i18n'
import { setPrefs, usePrefs } from '../../prefs'
import { apply, useStore } from '../../store'
import { Field, Section } from '../../ui'
import { unit } from '../../units'
import { Sections, type Update } from './FieldRow'
import { ANNOTATION, DIMENSION, GRIDLINE } from './fields'
import { Select } from '../../Select'

/* Dimension styles in the Properties panel, and the settings of the dimension and annotation tools. */

/**
 * A dimension style to choose: one of the drawing's styles, none, or a new style made from how
 * the dimension looks. Changing it changes only what the new style defines (`dimensionStylePatch`).
 */
function DimensionStyleChoice(props: { value: string; label: string; onChange: (value: string) => void }) {
  const styles = useStore((s) => s.doc.dimensionStyles)
  return (
    <>
      <label className="field">
        <span>{props.label}</span>
        <Select
          value={props.value}
          placeholder={t('Mixed')}
          onChange={props.onChange}
          options={[{ value: '', label: t('No style') }, ...Object.values(styles ?? {}).map((style) => ({ value: style.id, label: style.name === 'Standard' ? t('Standard') : style.name })), { value: 'new', label: t('New style from this dimension…') }]}
        />
      </label>
      {props.value !== '' && props.value !== 'mixed' && <p className="hint">{t('It takes what its style defines, shown with a link. A value set here instead is an exception, and the arrow beside it gives it back to the style.')}</p>}
    </>
  )
}

/** The operation that adds a style made from how a dimension looks, with its id. */
function newStyleOp(doc: Document, dimension: Partial<NodeOf<'dimension'>>): { op: Op; id: string } {
  const id = newId('dimstyle')
  const name = t('Dimension style {n}', { n: Object.keys(doc.dimensionStyles ?? {}).length + 1 })
  return { id, op: { op: 'add_dimension_style', dimensionStyle: { id, name, ...newDimensionStyle(styledDimension(doc, dimension)) } } }
}

/** The style of the selected dimensions. */
export function SelectedDimensionStyle({ dimensions }: { dimensions: NodeOf<'dimension'>[] }) {
  const current = dimensions.every((d) => d.dimensionStyle === dimensions[0].dimensionStyle) ? (dimensions[0].dimensionStyle ?? '') : 'mixed'
  const give = (value: string) => {
    const { doc } = useStore.getState()
    if (value === 'new') {
      // Made from the first of them, and given to them all.
      const made = newStyleOp(doc, dimensions[0])
      const after = applyOps(doc, [made.op])
      if (apply([made.op, ...dimensions.map((d): Op => ({ op: 'update_node', id: d.id, patch: dimensionStylePatch(after, d, made.id) }))])) showPanel('dimensionStyles')
    } else apply(dimensions.map((d): Op => ({ op: 'update_node', id: d.id, patch: dimensionStylePatch(doc, d, value || null) })))
  }
  return <DimensionStyleChoice value={current} label={t('Dimension style')} onChange={give} />
}

/** The drawing scale the annotations are made for; it records 1:n and changes no size. */
function DrawingScaleField() {
  const scale = usePrefs((s) => s.drawingScale)
  return <Field label={t('Drawing scale')} numeric prefix="1:" min={1} value={scale} onCommit={(next: number) => next > 0 && setPrefs({ drawingScale: next })} />
}

/** The properties of the dimension being drawn: their change goes to the tool and to what is selected. */
export function DimensionTool() {
  const template = useStore((s) => s.dimensionTemplate)
  const zero = { x: 0, y: 0 }
  const node = { id: '', parent: null, order: '', a: zero, b: zero, offset: 0, ...template, type: 'dimension' } as Node
  const update: Update = (patch) => {
    const next = { ...template }
    for (const [key, value] of Object.entries(patch(node))) {
      if (value === null) delete next[key]
      else next[key] = value
    }
    useStore.setState({ dimensionTemplate: next })
    const { doc, selection } = useStore.getState()
    const chosen = selection.flatMap((id) => {
      const one = doc.nodes[id]
      return one?.type === 'dimension' ? [one] : []
    })
    if (chosen.length > 0) apply(chosen.map((one): Op => ({ op: 'update_node', id: one.id, patch: patch(one) })))
  }
  return (
    <Section title={t('Command')}>
      <p className="hint">{t('These are the properties of the dimension you are drawing. A change also goes to the dimensions selected.')}</p>
      <DrawingScaleField />
      <Sections node={node} fields={DIMENSION.filter((f) => f.section)} update={update} />
    </Section>
  )
}

/** The grid lines drawn next: the label of the next one, its bubble and its line. */
export function GridlineTool() {
  const template = useStore((s) => s.gridlineTemplate)
  const zero = { x: 0, y: 0 }
  const node = { id: '', parent: null, order: '', a: zero, b: zero, label: '', ...template, type: 'gridline' } as Node
  const update: Update = (patch) => {
    const next = { ...template }
    for (const [key, value] of Object.entries(patch(node))) {
      if (value === null) delete next[key]
      else next[key] = value
    }
    useStore.setState({ gridlineTemplate: next })
  }
  return (
    <>
      <Section title={t('Grid line tool')}>
        <p className="hint">{t('Click where the grid line starts, then where it ends. Each one drawn takes the next letter or number: B after A, 2 after 1. These settings apply to the grid lines you draw next.')}</p>
        <p className="hint">{t('Afterwards, double-click a bubble to change its label.')}</p>
      </Section>
      <Sections node={node} fields={GRIDLINE.filter((f) => f.section)} update={update} />
    </>
  )
}

/** The look of the annotations drawn next: their ends, how much the leader curves, the text. */
export function AnnotationTool() {
  const template = useStore((s) => s.annotationTemplate)
  const zero = { x: 0, y: 0 }
  const node = { id: '', parent: null, order: '', a: zero, b: zero, text: '', ...template, type: 'annotation' } as Node
  const update: Update = (patch) => {
    const next = { ...template }
    for (const [key, value] of Object.entries(patch(node))) {
      if (value === null) delete next[key]
      else next[key] = value
    }
    useStore.setState({ annotationTemplate: next })
    const { doc, selection } = useStore.getState()
    const chosen = selection.flatMap((id) => {
      const one = doc.nodes[id]
      return one?.type === 'annotation' ? [one] : []
    })
    if (chosen.length > 0) apply(chosen.map((one): Op => ({ op: 'update_node', id: one.id, patch: patch(one) })))
  }
  return (
    <Section title={t('Command')}>
      <p className="hint">{t('Click what the note is about, click where the note goes, then type it. A change also goes to the annotations selected.')}</p>
      <DrawingScaleField />
      <Sections node={node} fields={ANNOTATION.filter((f) => f.section)} update={update} />
    </Section>
  )
}
