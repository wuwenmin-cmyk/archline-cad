import { useEffect, useMemo, useState } from 'react'
import { buildScene, componentsOf, sceneBounds, toSVG } from '@opencalque/core'
import { openComponent } from './actions'
import { svgUrl } from './carry'
import { parametricPicture } from './pictures'
import { COMPONENT_TYPE_FOLDERS, categoryName, inferredCategory } from './componentCategories'
import { registry, useExtensions } from './extensions'
import { t } from './i18n'
import { setTool, useStore } from './store'
import { IconButton } from './ui'
import { useWindows } from './windows'
import { Pencil, X } from 'lucide-react'

/** The drawing's components, in a window wide enough to see the drawings themselves. */
export function ComponentLibraryWindow() {
  const open = useWindows((s) => s.componentLibraryOpen)
  const close = () => useWindows.setState({ componentLibraryOpen: false })
  const doc = useStore((s) => s.doc)
  const version = useExtensions((s) => s.version)
  const [query, setQuery] = useState('')
  const [folders, setFolders] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (!open) return
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])

  const items = useMemo(() => {
    return componentsOf(doc)
      .filter((component) => !component.sheet)
      .map((component) => {
        const name = component.name ?? component.id
        const category = component.category ?? inferredCategory(name)
        const folder = COMPONENT_TYPE_FOLDERS.find((one) => one.categories.includes(category))?.id ?? 'other'
        const bounds = sceneBounds(buildScene(doc, component.id, registry))
        const width = bounds ? bounds.maxX - bounds.minX : 0
        const height = bounds ? bounds.maxY - bounds.minY : 0
        return {
          id: component.id,
          name,
          category,
          folder,
          picture: svgUrl(toSVG(doc, component.id, registry)),
          width,
          height,
          kind: undefined as string | undefined,
        }
      })
      .concat(
        [...registry.parametric.values()]
          .filter((kind) => /column/i.test(kind.kind))
          .map((kind) => ({
            id: `kind:${kind.kind}`,
            name: t(kind.label),
            category: 'columns',
            folder: 'columns',
            picture: parametricPicture(kind),
            width: 400,
            height: 400,
            kind: kind.kind,
          })),
      )
  }, [doc, version])

  const words = query.trim().toLowerCase()
  const shown = items.filter((item) => {
    const inFolder = folders.size === 0 || folders.has(item.folder)
    return inFolder && (!words || `${item.name} ${categoryName(item.category)}`.toLowerCase().includes(words))
  })

  const toggle = (id: string) =>
    setFolders((before) => {
      const next = new Set(before)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  if (!open) return null
  return (
    <div className="library-window-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="library-window" role="dialog" aria-label={t('Components')}>
        <header>
          <h2>{t('Components')}</h2>
          <span className="faint">{items.length}</span>
          <input
            className="library-search"
            type="search"
            value={query}
            placeholder={t('Search the components…')}
            aria-label={t('Search the components…')}
            onChange={(event) => setQuery(event.target.value)}
          />
          <IconButton title={t('Close')} onClick={close}>
            <X size={15} />
          </IconButton>
        </header>
        <div className="library-window-body">
          <aside className="library-filters">
            <button type="button" className={`library-filter${folders.size === 0 ? ' current' : ''}`} onClick={() => setFolders(new Set())}>
              {t('All')}
            </button>
            {COMPONENT_TYPE_FOLDERS.map((folder) => {
              const count = items.filter((item) => item.folder === folder.id).length
              return (
                <label className="library-filter" key={folder.id}>
                  <input type="checkbox" checked={folders.has(folder.id)} onChange={() => toggle(folder.id)} />
                  <span>{t(folder.name)}</span>
                  <em>{count}</em>
                </label>
              )
            })}
          </aside>
          <div className="library-results">
            {shown.length === 0 ? (
              <p className="hint">{t('Nothing matches.')}</p>
            ) : (
              <div className="library-grid">
                {shown.map((item) => (
                  <div
                    key={item.id}
                    className="library-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (item.kind) setTool('place', { type: 'parametric', kind: item.kind })
                      else setTool('place', { type: 'instance', component: item.id })
                      close()
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      if (item.kind) setTool('place', { type: 'parametric', kind: item.kind })
                      else setTool('place', { type: 'instance', component: item.id })
                      close()
                    }}
                  >
                    <span className="library-picture">
                      <img src={item.picture} alt="" draggable={false} />
                    </span>
                    <span className="library-card-name">{item.name}</span>
                    <span className="library-card-meta">
                      {item.width > 0 && item.height > 0 ? `${Math.round(item.width)} × ${Math.round(item.height)} mm` : categoryName(item.category)}
                    </span>
                    {!item.kind && (
                      <span className="library-card-edit" onClick={(event) => event.stopPropagation()}>
                        <IconButton title={t('Edit component')} onClick={() => openComponent(item.id)}>
                          <Pencil size={13} />
                        </IconButton>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
