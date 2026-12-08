import { useEffect, useRef, useState } from 'react'
import { executeById } from './commands'
import { t } from './i18n'
import { useStore } from './store'

/** One command as CAD writes it: its short name, the command it runs, and what it is called. */
interface Entry {
  alias: string
  command: string
  title: string
}

const ENTRIES: Entry[] = [
  { alias: 'L', command: 'tool.line', title: t('Line') },
  { alias: 'PL', command: 'tool.polyline', title: t('Polyline') },
  { alias: 'C', command: 'tool.circle', title: t('Circle') },
  { alias: 'REC', command: 'tool.rect', title: t('Rectangle') },
  { alias: 'A', command: 'tool.arc', title: t('Arc') },
  { alias: 'M', command: 'tool.move', title: t('Move') },
  { alias: 'CO', command: 'edit.duplicate', title: t('Copy') },
  { alias: 'RO', command: 'tool.rotate', title: t('Rotate') },
  { alias: 'SC', command: 'edit.scaleUp', title: t('Scale') },
  { alias: 'MI', command: 'edit.flipHorizontal', title: t('Mirror') },
  { alias: 'TR', command: 'tool.trim', title: t('Trim') },
  { alias: 'EX', command: 'tool.extend', title: t('Extend') },
  { alias: 'O', command: 'tool.offset', title: t('Offset') },
  { alias: 'F', command: 'tool.fillet', title: t('Fillet') },
  { alias: 'E', command: 'edit.delete', title: t('Erase') },
  { alias: 'U', command: 'edit.undo', title: t('Undo') },
  { alias: 'Z', command: 'view.zoomToFit', title: t('Zoom to fit') },
  { alias: 'DI', command: 'tool.dimension', title: t('Dimension') },
  { alias: 'T', command: 'tool.text', title: t('Text') },
  { alias: 'P', command: 'tool.hand', title: t('Pan') },
  { alias: 'H', command: 'panel.colors', title: t('Fills') },
  { alias: 'LA', command: 'panel.layers', title: t('Spaces') },
  { alias: 'AR', command: 'modifier.array', title: t('Array') },
  { alias: 'S', command: 'file.save', title: t('Save') },
]

/** Whether the event comes from a field the user is already typing in. */
function inField(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  return !!element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.tagName === 'SELECT' || element.isContentEditable)
}

/**
 * A CAD command line: it stays away until a letter is typed on the drawing, then lists the commands
 * that start with it. Enter runs the first, Escape puts it away.
 */
export function CommandLine() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [choice, setChoice] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const enabled = !useStore((s) => s.editingText)

  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  useEffect(() => {
    const show = () => {
      if (inField(document.activeElement)) return
      setText('')
      setChoice(0)
      setOpen(true)
    }
    window.addEventListener('opencalque:command-line', show)
    return () => window.removeEventListener('opencalque:command-line', show)
  }, [])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false)
        setText('')
      }
    }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [open])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (open) return
      if (!enabled || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || inField(e.target)) return
      // Digits are for the sizes typed while drawing, never for a command: no command is a number.
      if (e.key.length !== 1 || !/[a-zA-Z]/.test(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      setText(e.key.toUpperCase())
      setChoice(0)
      setOpen(true)
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [open, enabled])

  const matches = text
    ? ENTRIES.filter((entry) => entry.alias.startsWith(text) || entry.alias.includes(text) || entry.title.toLowerCase().includes(text.toLowerCase())).slice(0, 7)
    : ENTRIES.slice(0, 7)

  const run = (entry: Entry | undefined) => {
    if (!entry) return
    setOpen(false)
    setText('')
    executeById(entry.command)
  }

  if (!open) return null
  return (
    <div className="command-line" ref={box} role="dialog" aria-label={t('Command')} onMouseDown={(e) => e.stopPropagation()}>
      <div className="command-line-input">
        <span className="command-line-mark" />
        <input
          ref={input}
          value={text}
          spellCheck={false}
          autoComplete="off"
          placeholder={t('Type a command')}
          onChange={(e) => {
            setText(e.target.value.toUpperCase())
            setChoice(0)
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') {
              e.preventDefault()
              setOpen(false)
              setText('')
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(matches[choice] ?? matches[0])
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setChoice((n) => Math.min(matches.length - 1, n + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setChoice((n) => Math.max(0, n - 1))
            }
          }}
        />
      </div>
      <div className="command-line-list">
        {matches.length === 0 ? (
          <p className="hint">{t('No command starts with that')}</p>
        ) : (
          matches.map((entry, i) => (
            <button key={`${entry.alias}-${entry.command}-${i}`} type="button" className={i === choice ? 'current' : ''} onMouseDown={(e) => (e.preventDefault(), run(entry))}>
              <kbd>{entry.alias}</kbd>
              <span>{entry.title}</span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}
