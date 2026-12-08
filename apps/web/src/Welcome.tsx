import { useEffect, useRef, useState } from 'react'
import { FilePlus, FileText, FolderOpen, History, LayoutTemplate, MessageSquarePlus, Sparkles, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { guarded, newDocument, openDocument, openExample, openRecent } from './actions'
import { language, LANGUAGES, t } from './i18n'
import { platform } from './platform'
import { setPrefs, usePrefs } from './prefs'
import { forget, recoverable, restore, type Kept } from './recovery'
import { VERSION } from './release'
import { isDirty, useStore } from './store'
import { IconButton } from './ui'
import { UNITS } from './units'
import { useWindows } from './windows'
import { Select } from './Select'

const close = () => useWindows.setState({ welcomeOpen: false })

/** The mark of the app: sheets of tracing paper lying on one another. */
export function Logo({ size }: { size: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 104 104" aria-hidden>
      <rect x="0.5" y="0.5" width="103" height="103" rx="23.5" fill="#101F25" />
      <rect x="0.5" y="0.5" width="103" height="103" rx="23.5" stroke="#2B454A" />
      <path d="M26.884 52H30.472V48.412H34.06V44.824H37.648V41.236H41.236V37.648H44.824V34.06H48.412V30.472H55.588V34.06H59.176V37.648H62.764V41.236H66.352V44.824H69.94V48.412H73.528V52H77.116V80.704H59.176V62.764H44.824V80.704H26.884V52Z" fill="#49F2C2" />
      <path d="M19.708 48.412H23.296V44.824H26.884V41.236H30.472V37.648H34.06V34.06H37.648V30.472H41.236V26.884H48.412V23.296H55.588V26.884H62.764V30.472H66.352V34.06H69.94V37.648H73.528V41.236H77.116V44.824H80.704V48.412H84.292V55.588H73.528V52H69.94V48.412H66.352V44.824H62.764V41.236H59.176V37.648H55.588V34.06H48.412V37.648H44.824V41.236H41.236V44.824H37.648V48.412H34.06V52H30.472V55.588H19.708V48.412Z" fill="#B1FFE9" />
    </svg>
  )
}

function Choice(props: { icon: LucideIcon; title: string; note: string; onClick: () => void }) {
  return (
    <button className="welcome-choice" onClick={props.onClick}>
      <i>
        <props.icon size={20} strokeWidth={1.7} />
      </i>
      <strong>{props.title}</strong>
      <span>{props.note}</span>
    </button>
  )
}

/**
 * Where to begin, offered when the app starts without a file: an empty drawing, a file, one of
 * the drawings worked on lately (the desktop app keeps that list), or the example that comes
 * with the app.
 */
export function Welcome() {
  const open = useWindows((s) => s.welcomeOpen)
  const show = usePrefs((p) => p.showWelcome)
  const chosenLanguage = usePrefs((p) => p.language)
  const chosenUnit = usePrefs((p) => p.unit)
  const [recent, setRecent] = useState<{ name: string; path: string }[]>([])
  const [lost, setLost] = useState<Kept[]>([])

  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    box.current?.focus()
    let current = true
    platform.recent?.().then((files) => current && setRecent(files), () => {})
    recoverable().then((kept) => current && setLost(kept))
    return () => {
      current = false
    }
  }, [open])

  if (!open) return null
  const bringBack = (kept: Kept) =>
    guarded(async () => {
      if (isDirty() && !window.confirm(t('Discard unsaved changes?'))) return
      await restore(kept)
      close()
    })
  const throwAway = async (kept: Kept) => {
    await forget(kept)
    setLost((list) => list.filter((other) => other !== kept))
  }

  const openFile = async () => {
    const before = useStore.getState().doc
    await openDocument()
    // Stays when the file dialog was cancelled.
    if (useStore.getState().doc !== before) close()
  }

  return (
    <div className="palette-backdrop welcome-backdrop" onMouseDown={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
      {/* The window itself takes the keyboard, so that Esc closes it without any one control looking chosen. */}
      <div className="dialog welcome" role="dialog" aria-label={t('Welcome to ArchLine CAD')} tabIndex={-1} ref={box} onMouseDown={(e) => e.stopPropagation()}>
        <div className="welcome-head">
          <Logo size={46} />
          <div className="welcome-title">
            <h2>{t('Welcome to ArchLine CAD')}</h2>
            <p className="faint">{t('Plans and layouts drawn to scale, free and open source.')}</p>
          </div>
          <button className="welcome-news" onClick={() => useWindows.setState({ welcomeOpen: false, aboutOpen: true })}>
            <Sparkles size={13} />
            {t('What is new')}
            <span>{VERSION}</span>
          </button>
        </div>
        {lost.length > 0 && (
          <div className="welcome-recent welcome-recover">
            <h3>
              <TriangleAlert size={14} />
              {t('Unsaved work from a window that closed unexpectedly')}
            </h3>
            {lost.map((kept) => (
              <div key={kept.session} className="welcome-recover-row">
                <button title={t('Open it as an unsaved drawing')} onClick={() => bringBack(kept)}>
                  <History size={14} />
                  <span>{kept.fileName ?? kept.name}</span>
                  <span className="faint">{new Date(kept.changed).toLocaleString(language())}</span>
                </button>
                <IconButton title={t('Throw this unsaved work away')} onClick={() => throwAway(kept)}>
                  <X size={12} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
        <div className="welcome-choices">
          <Choice
            icon={FilePlus}
            title={t('New drawing')}
            note={t('Start from an empty page')}
            onClick={() => {
              close()
              newDocument()
            }}
          />
          <Choice icon={FolderOpen} title={t('Open a drawing…')} note={t('Carry on with a file from this computer')} onClick={openFile} />
          <Choice icon={LayoutTemplate} title={t('Start with the example')} note={t('A furnished flat to explore and take apart')} onClick={openExample} />
        </div>
        {recent.length > 0 && (
          <div className="welcome-recent">
            <h3>{t('Recent drawings')}</h3>
            {recent.map((file) => (
              <button key={file.path} title={file.path} onClick={() => openRecent(file.path)}>
                <FileText size={14} />
                <span>{file.name}</span>
                <span className="faint">{file.path}</span>
              </button>
            ))}
          </div>
        )}
        {/* Taken from the computer at the first start; here to be seen, and put right if the guess was wrong. */}
        <div className="welcome-settings">
          <label>
            <span>{t('Language')}</span>
            <Select value={chosenLanguage} onChange={(language) => setPrefs({ language })} options={[{ value: 'auto', label: t('Same as the system') }, ...LANGUAGES.map(([code, name]) => ({ value: code, label: name }))]} />
          </label>
          <label>
            <span>{t('Unit')}</span>
            <Select value={chosenUnit} onChange={(unit) => setPrefs({ unit: unit as typeof chosenUnit })} options={UNITS.map(([code, name]) => ({ value: code, label: t(name) }))} />
          </label>
        </div>
        <footer>
          <label>
            <input type="checkbox" checked={show} onChange={(e) => setPrefs({ showWelcome: e.target.checked })} />
            {t('Show this window when the app starts')}
          </label>
          <button className="text-button welcome-feedback" onClick={() => useWindows.setState({ welcomeOpen: false, feedbackOpen: true })}>
            <MessageSquarePlus size={13} />
            {t('Report a bug or suggest an idea')}
          </button>
        </footer>
      </div>
    </div>
  )
}
