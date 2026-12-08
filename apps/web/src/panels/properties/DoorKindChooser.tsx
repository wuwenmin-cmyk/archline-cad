import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type { NodeOf } from '@opencalque/core'
import { t } from '../../i18n'
import { registry, useExtensions } from '../../extensions'
import { FLOATING, useFloating } from '../../floating'
import { parametricPicture } from '../../pictures'
import { formatLength } from '../../units'
import type { FieldSpec } from './fields'
import type { Update } from './FieldRow'

/** The doors whose look comes in a Standard and a Thin drawing. */
const STYLED = new Set(['Single', 'Double', 'Sliding'])
const STYLES = ['Standard', 'Thin'] as const

interface DoorChoice {
  type: string
  style?: string
  name: string
  size: string
  picture: string
  key: string
}

/**
 * A door's type and style in one compact row: a small picture of the door as it is, its name and
 * size. Opening it shows every door, each drawn, to pick by look; the style is part of the choice.
 */
export function DoorKindChooser({ node, field, update }: { node: NodeOf<'parametric'>; field: FieldSpec; update: Update }) {
  const version = useExtensions((state) => state.version)
  const kind = registry.parametric.get(node.kind)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)
  const { closing, style } = useFloating(open, close, box, menu)
  const currentType = typeof node.props.type === 'string' ? node.props.type : 'Single'
  const currentStyle = STYLED.has(currentType) ? (typeof node.props.style === 'string' ? node.props.style : 'Thin') : undefined

  const choices = useMemo<DoorChoice[]>(() => {
    if (!kind) return []
    const types = field.options?.map((option) => option.value) ?? []
    const made: DoorChoice[] = []
    for (const type of types) {
      const styles: (string | undefined)[] = STYLED.has(type) ? [...STYLES] : [undefined]
      for (const one of styles) {
        const props = registry.resolveProps(kind, { ...node.props, type, ...(one ? { style: one } : { style: undefined }), width: undefined, height: undefined })
        made.push({
          type,
          style: one,
          name: `${t(type)}${one ? ` · ${t(one)}` : ''}`,
          size: `${formatLength(props.width)} × ${formatLength(props.height)}`,
          picture: parametricPicture(kind, props),
          key: `${type}:${one ?? ''}`,
        })
      }
    }
    return made
  }, [kind, node.props, field.options, version])

  if (!kind) return null
  const current = choices.find((one) => one.type === currentType && one.style === currentStyle) ?? choices.find((one) => one.type === currentType)
  const currentProps = registry.resolveProps(kind, node.props)
  const currentSize = `${formatLength(currentProps.width)} × ${formatLength(currentProps.height)}`
  const currentPicture = parametricPicture(kind, currentProps)
  const choose = (one: DoorChoice) => {
    const props = registry.resolveProps(kind, { ...node.props, type: one.type, ...(one.style ? { style: one.style } : {}), width: undefined, height: undefined })
    update(() => {
      const next: Record<string, unknown> = { ...node.props, type: one.type, width: props.width, height: props.height }
      if (one.style) next.style = one.style
      else delete next.style
      return { props: next }
    })
    close()
  }
  const toggle = () => {
    if (closing.current) return
    setOpen((was) => !was)
  }
  return (
    <span className="door-type-choice" ref={box} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" className="door-type-now" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
        {currentPicture ? <img src={currentPicture} alt="" /> : <i className="door-type-none" />}
        <span>
          <strong>{current?.name ?? t('Door')}</strong>
          <em>{currentSize}</em>
        </span>
        <ChevronDown size={13} />
      </button>
      {open &&
        createPortal(
          <div className={`color-menu door-type-menu ${FLOATING}`} ref={menu} style={style} role="dialog" aria-label={t(field.label)} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            {choices.map((one) => (
              <button key={one.key} type="button" className={`door-type-option${one.type === currentType && one.style === currentStyle ? ' active' : ''}`} onClick={() => choose(one)}>
                {one.picture ? <img src={one.picture} alt="" /> : <i className="door-type-none" />}
                <span>
                  <strong>{one.name}</strong>
                  <em>{one.size}</em>
                </span>
                {one.type === currentType && one.style === currentStyle && <Check size={12} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </span>
  )
}
