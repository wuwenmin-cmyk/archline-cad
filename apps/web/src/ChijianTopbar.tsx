import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Command, FilePlus, FolderOpen, Grid2X2, HelpCircle, History, House, Maximize2, Moon, Redo2, Save, Share2, Sun, Trash2, Undo2 } from 'lucide-react'
import { allCommands, executeById } from './commands'
import { t } from './i18n'
import { autosaves } from './autosave'
import { apply, isDirty, useStore } from './store'
import { showPage } from './navigation'
import { pagesOf, rootOf } from '@opencalque/core'
import { toggleTheme, useTheme } from './theme'
import { EditableText } from './ui'
import { displayName, signOut, useAuth } from './auth'
import { useWindows } from './windows'

/** The commands the topbar's menu offers; every one of them is an ArchLine CAD command. */
const GROUPS: { title: string; items: [string, string][] }[] = [
  { title: 'File', items: [['file.new', 'New'], ['file.open', 'Open'], ['file.save', 'Save'], ['file.saveAs', 'Save as'], ['file.import', 'Import'], ['file.export', 'Export']] },
  { title: 'Edit', items: [['edit.undo', 'Undo'], ['edit.redo', 'Redo'], ['edit.cut', 'Cut'], ['edit.copy', 'Copy'], ['edit.paste', 'Paste'], ['edit.delete', 'Delete'], ['edit.selectAll', 'Select all']] },
  { title: 'Draw', items: [['draw.wallShadows', 'Wall shadows'], ['opening.number', 'Number doors and windows'], ['opening.clearNumbers', 'Clear door and window numbers']] },
  { title: 'View', items: [['view.zoomToFit', 'Zoom to fit'], ['view.toggleGrid', 'Grid'], ['view.toggleTheme', 'Theme'], ['view.restoreLayout', 'Restore previous layout'], ['view.resetLayout', 'Reset layout']] },
  { title: 'Preferences', items: [['prefs.open', 'Preferences'], ['palette.open', 'Command palette'], ['help.welcome', 'Welcome'], ['help.feedback', 'Feedback']] },
]

const ICONS: Record<string, typeof FilePlus> = {
  'file.new': FilePlus,
  'file.open': FolderOpen,
  'file.save': Save,
  'file.saveAs': Save,
  'file.import': FolderOpen,
  'file.export': Share2,
  'edit.undo': Undo2,
  'edit.redo': Redo2,
  'edit.cut': Trash2,
  'edit.copy': FilePlus,
  'edit.paste': FilePlus,
  'edit.delete': Trash2,
  'edit.selectAll': Grid2X2,
  'draw.wallShadows': Sun,
  'view.zoomToFit': Maximize2,
  'view.toggleGrid': Grid2X2,
  'view.toggleTheme': Moon,
  'view.resetLayout': Grid2X2,
  'prefs.open': HelpCircle,
  'palette.open': Command,
  'help.welcome': HelpCircle,
  'help.feedback': HelpCircle,
}

/**
 * 尺间 topbar: the project's name, save state and the main actions, over ArchLine CAD's
 * document and commands. The rest of ArchLine CAD's menus stay reachable through this menu and
 * Ctrl+K, so replacing the menubar does not take a command away.
 */
const SHEET_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

/** A sheet tab's words: 图纸一 for the default 布局 1, or the name it was given. */
const sheetTab = (page: { name?: string }, index: number): string =>
  /^布局/.test(page.name ?? '') ? t('Sheet {n}', { n: SHEET_NUMBERS[index] ?? index + 1 }) : page.name || t('Sheet')

export function ChijianTopbar() {
  const [open, setOpen] = useState(false)
  const bar = useRef<HTMLElement>(null)
  const name = useStore((s) => s.doc.name)
  const dirty = useStore(isDirty)
  const file = useStore((s) => s.file)
  const doc = useStore((s) => s.doc)
  const user = useAuth((s) => s.user)
  const scope = useStore((s) => s.scope)
  const dark = useTheme((s) => s.dark)
  const commands = allCommands()

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.chijian-topbar')) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  const run = (id: string) => {
    setOpen(false)
    executeById(id)
  }

  return (
    <header className="chijian-topbar" ref={bar}>
      <div className="chijian-top-left">
        <button className="chijian-menu-btn" title={t('Menu')} aria-label={t('Menu')} onClick={() => setOpen(!open)}>
          <House size={20} />
        </button>
        <button className="chijian-project" onClick={() => useWindows.setState({ welcomeOpen: true })}>
          <span>{name}</span>
          <ChevronDown size={13} />
        </button>
        <span className={`chijian-save${dirty ? ' is-saving' : ''}`}>
          {dirty ? (autosaves(file) ? t('Saving…') : t('Unsaved changes')) : autosaves(file) ? t('Saved') : t('Unsaved changes')}
        </span>
      </div>

      <nav className="chijian-doc-tabs" aria-label={t('Pages')}>
        {pagesOf(doc).map((page, index) => (
          <button
            key={page.id}
            type="button"
            className={rootOf(doc, scope)?.id === page.id ? 'current' : undefined}
            onClick={() => showPage(page.id)}
            title={page.name ?? undefined}
          >
            {page.layout ? sheetTab(page, index) : t('Model')}
          </button>
        ))}
      </nav>

      <div className="chijian-top-right">
        <button className="chijian-icon" title={t('Backups')} onClick={() => run('file.backups')}>
          <History size={16} />
        </button>
        <button className="chijian-icon" title={t('Zoom to fit')} onClick={() => run('view.zoomToFit')}>
          <Maximize2 size={16} />
        </button>
        <button className="chijian-theme-toggle" title={t('Theme')} onClick={toggleTheme}>
          <span className="chijian-theme-track"><i className={dark ? 'is-dark' : ''} /></span>
          {dark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        <button className="chijian-me" title={user ? t('Sign out') : t('Sign in')} onClick={() => void signOut()}>{user ? displayName(user).slice(0, 2).toUpperCase() || 'A' : 'JD'}</button>
      </div>

      {open && (
        <div className="chijian-menu-pop" role="menu">
          <div className="chijian-menu-head">
            <strong>ArchLine</strong>
            <span>CAD</span>
          </div>
          {GROUPS.map((group) => (
            <div className="chijian-menu-group" key={group.title}>
              <div className="chijian-menu-title">{t(group.title)}</div>
              {group.items.map(([id, fallback]) => {
                const command = commands.find((c) => c.id === id)
                if (!command) return null
                const Icon = ICONS[id] ?? Command
                return (
                  <button
                    key={id}
                    role="menuitem"
                    className="chijian-menu-item"
                    disabled={command.when ? !command.when() : false}
                    onClick={() => run(id)}
                  >
                    <Icon size={15} />
                    <span>{t(command.title || fallback)}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </header>
  )
}
