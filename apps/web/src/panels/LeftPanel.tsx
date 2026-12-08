import { searchable } from '../search'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { Camera, ChevronDown, ChevronRight, Download, Eye, EyeOff, FileCode, Files, FileText, Image, Maximize2, MoveHorizontal, LayoutGrid, Lock, LockOpen, PaintBucket, Pencil, Plus, Replace, Save, ScanEye, Search, Table2, Trash2, Copy, Ungroup, Upload, WandSparkles } from 'lucide-react'
import { buildScene, childrenOf, componentPlacements, componentsOf, layersOf, lookedAt, newId, pagesOf, rootOf, sceneBounds, viewsLookingAt, toSVG, type Document, type Node, type NodeOf, type Op, type ParametricKind, type Pattern, type Variant, colorsOf, colorUses } from '@opencalque/core'
import { addPage, browseInstances, deleteEntry, deleteUnusedComponents, editModel, exportAllLayoutsDxf, exportAllLayoutsPdf, exportDxf, exportPdf, exportPng, exportSheetDxf, exportSheetPng, importDxfAsComponent, importDxfComponents, importDxfSeparately, libraryOps, moveInOrder, duplicatePage, openComponent, placeIn, replaceInstances, stopBrowsing, zoomToFit, zoomToViewMark, zoomToViewPicture } from '../actions'
import { EntryChoice } from '../EntryChoice'
import { entryName, entryOf, modelEntry, modelsOf } from '../entries'
import { parametricPicture } from '../pictures'
import { carry, svgUrl } from '../carry'
import { categoryName, COMPONENT_CATEGORIES, COMPONENT_TYPE_FOLDERS, inferredCategory } from '../componentCategories'
import { Select } from '../Select'
import { classifyLayerOps } from '../layers'
import { ColorChoice } from '../ColorChoice'
import { FillSwatch } from '../FillChoice'
import { addTextureFile, hrefOfTexture, texturePattern, textures, type Texture } from '../textures'
import { registry, useExtensions } from '../extensions'
import { msg, t } from '../i18n'
import { MoreMenu } from '../MoreMenu'
import { editComponent, showPage } from '../navigation'
import { setPrefs, usePrefs } from '../prefs'
import { apply, select, selectViewPart, setTool, useStore, type ViewPart } from '../store'
import { EditableText, IconButton, labelOf, TypeIcon } from '../ui'
import { toast, useWindows } from '../windows'
import { PanelActions } from '../panelHead'

const rename = (id: string) => (name: string) => apply([{ op: 'update_node', id, patch: { name } }])
/**
 * The drawing's shared colours: named colours that objects are linked to instead of having a
 * colour of their own. Changing one here changes everything linked to it.
 */
export function Colors() {
  const doc = useStore((s) => s.doc)
  const colors = colorsOf(doc)
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const shown = needle ? colors.filter((color) => color.name.toLowerCase().includes(needle)) : colors
  const update = (id: string, patch: Record<string, unknown>) => apply([{ op: 'update_color', id, patch }])
  const add = () => apply([{ op: 'add_color', color: { name: t('Colour {n}', { n: colors.length + 1 }), value: '#0d99ff' } }])
  return (
    <section className="section untitled">
      <PanelActions>
        <IconButton title={t('Add a shared colour')} onClick={add}>
          <Plus size={14} />
        </IconButton>
      </PanelActions>
      <label className="fills-search">
        <Search size={13} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search fills')} aria-label={t('Search fills')} />
      </label>
      {shown.length === 0 && <p className="hint">{needle ? t('No fills match') : t('No shared colours yet')}</p>}
      {shown.map((color) => {
        const uses = colorUses(doc, color.id)
        return (
          <div key={color.id} className="row">
            {/* The app's own colour window, which has an opacity, as the browser's does not. */}
            <ColorChoice compact plain title={t('Changes every object linked to it')} stored={color.value} fallback={color.value} commit={(value) => typeof value === 'string' && update(color.id, { value })} />
            <EditableText value={color.name} onChange={(name) => update(color.id, { name })} />
            <span className="faint uses" title={t('Objects and layers linked to this colour')}>
              {uses}
            </span>
            <IconButton title={t('Delete this shared colour. What used it keeps the colour, unlinked')} onClick={() => apply([{ op: 'remove_color', id: color.id }])}>
              <Trash2 size={13} />
            </IconButton>
          </div>
        )
      })}
      <TextureFills query={query} />
      <FillPresets query={query} />
      <TablesBelowFills />
    </section>
  )
}

/** The textures a floor or a closed shape can be covered with, and the size one tile stands for. */
function TextureFills({ query }: { query: string }) {
  const doc = useStore((s) => s.doc)
  const selection = useStore((s) => s.selection)
  const input = useRef<HTMLInputElement>(null)
  const [version, setVersion] = useState(0)
  const needle = query.trim().toLowerCase()
  const list = textures().filter((texture) => !needle || texture.name.toLowerCase().includes(needle))
  const targets: Node[] = selection.flatMap((id): Node[] => {
    const node = doc.nodes[id]
    if (!node) return []
    if (node.type === 'room' || node.type === 'rect' || node.type === 'ellipse') return [node]
    if (node.type === 'polyline' && node.closed) return [node]
    return []
  })
  const current = targets[0]?.style?.pattern
  const currentId = current?.kind === 'Image' ? current.asset : undefined
  const currentWidth = Math.round(current?.kind === 'Image' ? (current.spacing ?? 1200) : 1200)
  const choose = async (texture: Texture) => {
    if (targets.length === 0) return toast(t('Select a room or shape first'))
    try {
      const pattern: Pattern = texturePattern(texture, await hrefOfTexture(texture))
      apply(targets.map((node): Op => ({ op: 'update_node', id: node.id, patch: { style: { ...node.style, pattern } } })))
      toast(t('Applied {name}', { name: texture.name }))
    } catch {
      toast(t('This texture could not be loaded'))
    }
  }
  const add = async (file: File | undefined) => {
    if (!file) return
    try {
      const texture = await addTextureFile(file)
      setVersion(version + 1)
      await choose(texture)
    } catch {
      toast(t('This texture could not be loaded'))
    }
  }
  const setWidth = (width: number) => {
    if (!Number.isFinite(width) || width < 50 || targets.length === 0) return
    const ratio = current?.kind === 'Image' && current.spacing && current.height ? current.height / current.spacing : 1
    apply(
      targets.map((node): Op => {
        const pattern = node.style?.pattern
        if (pattern?.kind !== 'Image') return { op: 'update_node', id: node.id, patch: {} }
        return { op: 'update_node', id: node.id, patch: { style: { ...node.style, pattern: { ...pattern, spacing: width, height: Math.round(width * ratio) } } } }
      }),
    )
  }
  return (
    <div className="fill-textures" data-version={version}>
      <div className="fill-textures-head">
        <h3>{t('Textures')}</h3>
        <IconButton title={t('Add a texture image…')} onClick={() => input.current?.click()}>
          <Plus size={13} />
        </IconButton>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => void add(e.target.files?.[0])} />
      {list.length === 0 && <p className="hint">{t('No textures match')}</p>}
      <div className="fill-texture-grid">
        {list.map((texture) => (
          <button key={texture.id} type="button" className={texture.id === currentId ? 'active' : ''} title={texture.name} onClick={() => void choose(texture)}>
            <img src={texture.href ?? texture.file} alt="" draggable={false} />
            <span>{texture.name}</span>
          </button>
        ))}
      </div>
      {targets.length > 0 && currentId && (
        <label className="fill-texture-scale">
          <span>{t('Tile width')}</span>
          <input
            key={currentWidth}
            type="number"
            min={50}
            step={10}
            defaultValue={currentWidth}
            onBlur={(e) => setWidth(Number(e.target.value))}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <span>mm</span>
        </label>
      )}
    </div>
  )
}

interface FillPreset {
  id: string
  name: string
  fill: string
  pattern?: Pattern
}

const FILL_PRESETS_KEY = 'opencalque.fills'

function storedFills(): FillPreset[] {
  try {
    const value = JSON.parse(localStorage.getItem(FILL_PRESETS_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((one): one is FillPreset => !!one && typeof one === 'object' && typeof one.id === 'string') : []
  } catch {
    return []
  }
}

/** Fill presets for rooms and floors: a colour and a hatch kept together, ready to be put on another room. */
function FillPresets({ query }: { query: string }) {
  const doc = useStore((s) => s.doc)
  const selection = useStore((s) => s.selection)
  const [presets, setPresets] = useState<FillPreset[]>(storedFills)
  const needle = query.trim().toLowerCase()
  const shown = needle ? presets.filter((preset) => preset.name.toLowerCase().includes(needle)) : presets
  const rooms = selection.flatMap((id) => {
    const node = doc.nodes[id]
    return node?.type === 'room' ? [node] : []
  })
  const persist = (next: FillPreset[]) => {
    setPresets(next)
    try {
      localStorage.setItem(FILL_PRESETS_KEY, JSON.stringify(next))
    } catch {
      // A full storage only means the presets do not outlive the tab.
    }
  }
  const save = () => {
    if (rooms.length !== 1) return toast(t('Select a room or floor first'))
    const room = rooms[0]
    const material = room.material ? doc.materials?.[room.material] : undefined
    const fill = room.style?.fill ?? material?.fill ?? '#dfe6f0'
    const pattern = room.style?.pattern ?? material?.pattern
    persist([...presets, { id: `fill_${Date.now().toString(36)}`, name: t('Fill {n}', { n: presets.length + 1 }), fill, ...(pattern ? { pattern } : {}) }])
  }
  const applyPreset = (preset: FillPreset) => {
    if (rooms.length === 0) return toast(t('Select a room or floor first'))
    apply(
      rooms.map((room): Op => ({
        op: 'update_node',
        id: room.id,
        patch: { style: { ...room.style, fill: preset.fill, ...(preset.pattern ? { pattern: preset.pattern } : { pattern: undefined }) } },
      })),
    )
    toast(t('Applied {name}', { name: preset.name }))
  }
  return (
    <div className="fill-presets">
      <div className="fill-presets-head">
        <h3>{t('Fill presets')}</h3>
        <IconButton title={t('Save the selected room’s fill')} onClick={save}>
          <Save size={13} />
        </IconButton>
      </div>
      {shown.length === 0 ? (
        <p className="hint">{needle ? t('No fills match') : t('No fill presets yet')}</p>
      ) : (
        shown.map((preset) => (
          <div key={preset.id} className="fill-preset" onClick={() => applyPreset(preset)} title={t('Apply this fill')}>
            <FillSwatch fill={preset.fill} pattern={preset.pattern} />
            <EditableText
              value={preset.name}
              onChange={(name) => persist(presets.map((one) => (one.id === preset.id ? { ...one, name } : one)))}
            />
            <span onClick={(e) => e.stopPropagation()}>
              <IconButton title={t('Delete this fill preset')} onClick={() => persist(presets.filter((one) => one.id !== preset.id))}>
                <Trash2 size={12} />
              </IconButton>
            </span>
          </div>
        ))
      )}
    </div>
  )
}

/** The schedules of the drawing: rooms, doors and windows, and the other counts, added where you are looking. */
export function Tables() {
  const doc = useStore((s) => s.doc)
  const tables = Object.values(doc.nodes).filter((n) => n.type === 'table')
  const create = (schedule: string, title: string) => {
    const { view, viewport, scope } = useStore.getState()
    const id = newId('table')
    const x = (viewport.width / 2 - view.x) / view.zoom
    const y = (viewport.height / 2 - view.y) / view.zoom
    const fields: Record<string, Record<string, string>> = {
      rooms: { name: t('Name'), material: t('Material'), area: t('Area') },
      openings: { kind: t('Kind'), width: t('Width'), height: t('Height'), count: t('Count') },
      walls: { material: t('Material'), thickness: t('Thickness'), count: t('Count'), length: t('Length'), area: t('Area'), volume: t('Volume') },
      floors: { material: t('Material'), rooms: t('Rooms'), area: t('Area') },
      objects: { symbol: t('Symbol'), name: t('Name'), count: t('Count') },
      controls: { symbol: t('Symbol'), name: t('Name'), controls: t('Controls') },
    }
    const labels = { ...(fields[schedule] ?? {}), total: t('Total'), none: t('None') }
    if (!apply([{ op: 'add_node', node: { id, type: 'table', parent: scope, x, y, schedule, title, labels, size: 200 } }])) return
    select([id])
  }
  const choices: { schedule: string; title: string }[] = [
    { schedule: 'rooms', title: t('Room schedule') },
    { schedule: 'openings', title: t('Door and window schedule') },
    { schedule: 'walls', title: t('Wall schedule') },
    { schedule: 'floors', title: t('Floor schedule') },
    { schedule: 'objects', title: t('Object schedule') },
    { schedule: 'controls', title: t('Control schedule') },
  ]
  return (
    <section className="section untitled table-panel">
      <PanelActions>
        <IconButton title={t('Add a room schedule')} onClick={() => create('rooms', t('Room schedule'))}>
          <Plus size={14} />
        </IconButton>
      </PanelActions>
      <div className="table-choices">
        <h3>{t('Schedules')}</h3>
        <div className="table-choice-group">
          {choices.map((choice) => (
            <button key={choice.schedule} type="button" className="table-choice" onClick={() => create(choice.schedule, choice.title)}>
              <Table2 size={14} />
              <span>{choice.title}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="table-list">
        <h3>{t('On this drawing')}</h3>
        {tables.length === 0 ? (
          <p className="hint">{t('No tables yet')}</p>
        ) : (
          tables.map((table) => (
            <div key={table.id} className="row table-row" onClick={() => select([table.id])} title={t('Show this table')}>
              <Table2 size={13} />
              <span className="table-row-name">{table.title || t('Table')}</span>
              <span className="faint">{table.schedule}</span>
            </div>
          ))
        )}
      </div>
    </section>
  )
}

/** The schedules on the drawing, listed under the fills; a table is added here once there are some. */
function TablesBelowFills() {
  const doc = useStore((s) => s.doc)
  const tables = Object.values(doc.nodes).filter((n) => n.type === 'table')
  const scheduleName = (schedule: string) => {
    const known: Record<string, string> = {
      objects: t('Objects'),
      floors: t('Floors'),
      rooms: t('Rooms'),
      walls: t('Walls'),
      openings: t('Doors and windows'),
      controls: t('Controls'),
    }
    return known[schedule] ?? schedule
  }
  return (
    <div className="fills-tables">
      <h3>{t('Tables')}</h3>
      <table className="fills-table">
        <thead>
          <tr>
            <th>{t('Name')}</th>
            <th>{t('Type')}</th>
            <th>{t('Fields')}</th>
          </tr>
        </thead>
        <tbody>
          {tables.length === 0 ? (
            <tr>
              <td colSpan={3} className="faint">
                {t('No tables yet')}
              </td>
            </tr>
          ) : (
            tables.map((table) => (
              <tr key={table.id} onClick={() => select([table.id])} title={t('Show this table')}>
                <td>{table.title || scheduleName(table.schedule)}</td>
                <td>{scheduleName(table.schedule)}</td>
                <td>{table.columns?.length ?? 0}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

/** Marks a drag as one of our rows, so nothing else reacts to it. */
const ROW_DRAG = 'application/x-opencalque-node'

/** The rows being dragged, and the list they come from: pages are not dropped among objects. */
let dragged: { list: 'pages' | 'objects'; ids: string[] } | null = null

type Drop = 'above' | 'below' | 'into'

/** Where over a row the pointer is: in its top or bottom half; or, on a row that can hold others, in its middle half, which is into it. */
const where = (e: DragEvent, holds: boolean): Drop => {
  const box = e.currentTarget.getBoundingClientRect()
  const at = (e.clientY - box.top) / box.height
  return holds && at > 0.25 && at < 0.75 ? 'into' : at < 0.5 ? 'above' : 'below'
}

/**
 * Makes a row of a list draggable, taking `take()` along (the rows selected with it), and lets
 * rows of the same list be dropped above or below it, or into it when it `holds` others (a
 * group); `place` is told which. A row being dragged, or inside one (`within`), is not a place to drop.
 */
function useRowDrag(list: 'pages' | 'objects', id: string, enabled: boolean, take: () => string[], place: (ids: string[], where: Drop) => void, holds = false, within: (ids: string[]) => boolean = () => false) {
  const [drop, setDrop] = useState<Drop | null>(null)
  // Only a drag that carries rows: a row dragged out of sight in a long list is no longer drawn, so
  // its dragend never comes and `dragged` may be left over from it.
  const accepts = (e: DragEvent) => enabled && e.dataTransfer.types.includes(ROW_DRAG) && dragged?.list === list && !dragged.ids.includes(id) && !within(dragged.ids)
  return {
    drop,
    handlers: {
      draggable: enabled,
      onDragStart: (e: DragEvent) => {
        dragged = { list, ids: take() }
        e.dataTransfer.setData(ROW_DRAG, dragged.ids.join(' '))
        e.dataTransfer.effectAllowed = 'move'
      },
      onDragEnd: () => {
        dragged = null
      },
      onDragOver: (e: DragEvent) => {
        if (!accepts(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDrop(where(e, holds))
      },
      // Going over the name or a button of the row is not leaving it.
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setDrop(null)
      },
      onDrop: (e: DragEvent) => {
        setDrop(null)
        if (!accepts(e)) return
        e.preventDefault()
        place(dragged!.ids, where(e, holds))
        dragged = null
      },
    },
  }
}

/** A page in the list: a click shows it; dragged, it takes its place among the others. */
const SHEET_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const FLOOR_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

/** A layout's name in the sidebar: 图纸一 for a plain 布局 1, or the name it was given. */
const sheetName = (page: { name?: string }, index: number): string =>
  /^布局/.test(page.name ?? '') ? t('Sheet {n}', { n: SHEET_NUMBERS[index] ?? index + 1 }) : page.name || t('Layout')

/** A floor's name in the sidebar: 楼层一 for a plain page, or the name it was given. */
const floorName = (page: { name?: string }, index: number): string =>
  /^页面|^Page|^楼层/.test(page.name ?? '') ? t('Floor {n}', { n: FLOOR_NUMBERS[index] ?? index + 1 }) : page.name || t('Floor')

export function Pages() {
  const doc = useStore((s) => s.doc)
  const version = useExtensions((s) => s.version)
  const layouts = pagesOf(doc).filter((page) => page.layout === true)
  const current = useStore((s) => s.scope)
  const selection = useStore((s) => s.selection)
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const cards = layouts.flatMap((page, pageIndex) => {
    const papers = childrenOf(doc, page.id).filter((node): node is NodeOf<'paper'> => node.type === 'paper')
    return (papers.length > 0 ? papers : [null]).map((paper, paperIndex) => {
      const sheet = paper?.titleBlock?.number || sheetName(page, pageIndex)
      const layoutName = /^布局/.test(page.name ?? '') ? t('Layout {n}', { n: SHEET_NUMBERS[pageIndex] ?? pageIndex + 1 }) : page.name || t('Layout')
      const name = `${pageIndex + 1} — ${layoutName}${papers.length > 1 ? ` · ${paperIndex + 1}` : ''}`
      return { key: `${page.id}:${paper?.id ?? 'page'}`, page, paper, pageIndex, paperIndex, sheet, name }
    })
  })
  const shown = cards.filter((card) => !needle || `${card.name} ${card.sheet}`.toLowerCase().includes(needle))
  const pictures = useMemo(
    () =>
      new Map(
        cards.map(({ key, page, paper }) => [
          key,
          svgUrl(
            toSVG(doc, page.id, registry, paper ? { area: { minX: paper.x, minY: paper.y, maxX: paper.x + paper.width, maxY: paper.y + paper.height } } : {}),
          ),
        ]),
      ),
    [doc, version],
  )
  const add = () => {
    const id = newId('page')
    const paper = newId('paper')
    const frame = doc.layers.layer_frame ? { layer: 'layer_frame' } : {}
    const name = t('Layout {n}', { n: layouts.length + 1 })
    // The new sheet inherits the frame of the last layout, so all layouts look alike. Only the
    // drawing itself is left blank.
    const previous = layouts.at(-1)
    const previousPaper = previous ? childrenOf(doc, previous.id).find((node) => node.type === 'paper') : undefined
    const inherited = previousPaper?.type === 'paper' && previousPaper.frameComponent
      ? { frameComponent: previousPaper.frameComponent }
      : { titleBlock: {} }
    // A new layout is a bare sheet: it does not copy the view of the layout before it.
    const ops: Op[] = [
      { op: 'add_node', node: { id, type: 'page', name, layout: true } },
      { op: 'add_node', node: { id: paper, type: 'paper', parent: id, x: 0, y: 0, width: 420, height: 297, scale: 1, ...inherited, ...frame } },
    ]
    if (apply(ops)) {
      showPage(id)
      requestAnimationFrame(zoomToFit)
    }
  }
  return (
    <section className="section untitled layouts-panel">
      <PanelActions>
        <IconButton title={t('Add layout')} onClick={add}>
          <Plus size={14} />
        </IconButton>
        <IconButton title={t('Export all layouts as PDF')} onClick={() => void exportAllLayoutsPdf()}>
          <FileText size={14} />
        </IconButton>
        <IconButton title={t('Export all layouts as DXF')} onClick={() => void exportAllLayoutsDxf()}>
          <FileCode size={14} />
        </IconButton>
      </PanelActions>
      <input
        type="search"
        className="panel-search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('Search layouts…')}
        aria-label={t('Search layouts')}
      />
      {layouts.length === 0 ? (
        <p className="hint">{t('No layouts yet. Add one to arrange the drawing on a sheet.')}</p>
      ) : shown.length === 0 ? (
        <p className="hint">{t('Nothing matches.')}</p>
      ) : (
        <div className="layout-cards">
          {shown.map(({ key, page, paper, sheet, name }) => (
            <div
              key={key}
              className={`layout-card${paper ? (selection.includes(paper.id) ? ' current' : '') : rootOf(doc, current)?.id === page.id ? ' current' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                showPage(page.id)
                if (paper) select([paper.id])
                requestAnimationFrame(zoomToFit)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                showPage(page.id)
                if (paper) select([paper.id])
                requestAnimationFrame(zoomToFit)
              }}
            >
              <span className="layout-card-name">{name}</span>
              <span className="layout-thumb">
                <img src={pictures.get(key)} alt="" />
              </span>
              <span className="layout-card-more" onClick={(event) => event.stopPropagation()}>
                <MoreMenu
                  title={t('Layout actions')}
                  actions={[
                    { label: t('PNG image'), icon: <Image size={13} />, run: () => void (paper ? exportSheetPng(page.id, paper.id, 4000) : exportPng(page.id, 4000)) },
                    { label: t('PDF'), icon: <FileText size={13} />, run: () => void exportPdf(paper ? [paper.id] : undefined) },
                    { label: t('DWG (DXF)'), icon: <FileCode size={13} />, run: () => void (paper ? exportSheetDxf(page.id, paper.id) : exportDxf(page.id)) },
                    {
                      label: t('Delete layout'),
                      icon: <Trash2 size={13} />,
                      run: () => {
                        const message = paper ? t('Delete this sheet?') : t('Delete this layout, its paper and its viewports?')
                        if (window.confirm(message)) apply([{ op: 'remove_node', id: paper?.id ?? page.id }])
                      },
                    },
                  ]}
                />
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function Layers() {
  const doc = useStore((s) => s.doc)
  const active = useStore((s) => s.activeLayer)
  const scope = useStore((s) => s.scope)
  const layers = layersOf(doc)
  const pages = pagesOf(doc)
  const floors = pages.filter((page) => page.layout !== true)
  const currentPage = rootOf(doc, scope)?.id
  const update = (id: string, patch: Record<string, unknown>) => apply([{ op: 'update_layer', id, patch }])
  // Once a drawing, the objects it holds are put on the layers of what they are: walls on Walls,
  // doors on Doors, and the layers are made when it has none of them.
  const organized = useRef<string | null>(null)
  useEffect(() => {
    if (organized.current === doc.id) return
    organized.current = doc.id
    const ops = classifyLayerOps(doc)
    if (ops.length > 0) apply(ops)
    const now = useStore.getState().doc
    if (now.layers.layer_1 && !Object.values(now.nodes).some((node) => node.layer === 'layer_1')) apply([{ op: 'remove_layer', id: 'layer_1' }])
  }, [doc.id])
  /** Opens a page and fits it: a layout lives in paper millimetres, far from the model's own view. */
  const openPage = (id: string) => {
    select([])
    if (id === currentPage) return
    showPage(id)
    requestAnimationFrame(zoomToFit)
  }
  const shownName = (layer: (typeof layers)[number]) => (layer.name.startsWith('Layer:') ? t(layer.name) : layer.name)
  const layerRow = (layer: (typeof layers)[number]) => (
    <div
      key={layer.id}
      className={`row clickable layer-row${layer.id === active ? ' current' : ''}`}
      title={t('New objects go on the highlighted layer')}
      onClick={() => useStore.setState({ activeLayer: layer.id })}
    >
      <ColorChoice
        compact
        title={t('Colour of the layer: the lines on it that have none of their own, and the components placed on it, take it')}
        stored={layer.color}
        fallback="#1f1f1f"
        unset={msg('none')}
        commit={(color) => update(layer.id, { color: (color as string | undefined) ?? null })}
      />
      <EditableText value={shownName(layer)} onChange={(name) => update(layer.id, { name })} />
      <span className="layer-actions" onClick={(event) => event.stopPropagation()}>
        <IconButton
          title={layer.locked ? t('Unlock layer') : t('Lock layer')}
          onClick={() => update(layer.id, { locked: !layer.locked })}
        >
          {layer.locked ? <Lock size={12} /> : <LockOpen size={12} />}
        </IconButton>
        <IconButton
          title={layer.visible === false ? t('Show layer') : t('Hide layer')}
          onClick={() => update(layer.id, { visible: layer.visible === false })}
        >
          {layer.visible === false ? <EyeOff size={12} /> : <Eye size={12} />}
        </IconButton>
        <IconButton
          title={t('Delete layer')}
          disabled={layers.length <= 1}
          onClick={() => apply([{ op: 'remove_layer', id: layer.id }])}
        >
          <Trash2 size={12} />
        </IconButton>
      </span>
    </div>
  )
  const addFloor = () => {
    const id = newId('page')
    if (apply([{ op: 'add_node', node: { id, type: 'page', name: t('Floor {n}', { n: floors.length + 1 }) } }])) {
      showPage(id)
      requestAnimationFrame(zoomToFit)
    }
  }
  const addLayer = () => {
    const id = newId('layer')
    const count = Object.keys(doc.layers).length
    if (apply([{ op: 'add_layer', layer: { id, name: t('Layer {n}', { n: count + 1 }), color: '#6b7280' } }])) useStore.setState({ activeLayer: id })
  }
  return (
    <section className="section untitled">
      <PanelActions>
        <IconButton title={t('Put every object on the layer of what it is')} onClick={() => apply(classifyLayerOps(doc))}>
          <WandSparkles size={14} />
        </IconButton>
        <IconButton title={t('Add floor')} onClick={addFloor}>
          <Plus size={14} />
        </IconButton>
      </PanelActions>
      <div className="spaces">
        <div className="space-section">
          <h3>{t('Building floors')}</h3>
          {floors.length === 0 && <p className="hint space-empty">{t('No floors yet')}</p>}
          {floors.map((page, index) => (
            <div key={page.id} className={`row clickable space-row model-row${page.id === currentPage ? ' current' : ''}`} onClick={() => openPage(page.id)}>
              <Files size={13} />
              <EditableText value={floorName(page, index)} onChange={(name) => apply([{ op: 'update_node', id: page.id, patch: { name } }])} />
              {floors.length > 1 && (
                <span className="space-row-action" onClick={(event) => event.stopPropagation()}>
                  <IconButton title={t('Delete floor')} onClick={() => apply([{ op: 'remove_node', id: page.id }])}>
                    <Trash2 size={12} />
                  </IconButton>
                </span>
              )}
            </div>
          ))}
          <button type="button" className="space-create" onClick={addFloor}>
            <Plus size={13} />
            <span>{t('Floor')}</span>
          </button>
        </div>
      </div>
      <h3 className="space-layers">{t('Layers')}</h3>
      <div className="layer-add-row">
        <button type="button" className="space-create" onClick={addLayer}>
          <Plus size={13} />
          <span>{t('Add layer')}</span>
        </button>
      </div>
      {layers.map(layerRow)}
    </section>
  )
}

/** Puts a component of the drawing on the pointer to be placed, or under it while it is dragged to the drawing (`carried`). */
const placeComponent = (id: string) => (carried = false) => setTool('place', { type: 'instance', component: id, carried })

/** Puts one more object of a model on the pointer, with the same parameters, or under it while it is dragged (`carried`). */
const placeModel = (model: Variant) => (carried = false) => setTool('place', { type: 'parametric', kind: model.kind, props: model.props, carried })

/** The shelf a parametric object belongs on: by its kind, its label and the room it says. */
function kindShelf(kind: ParametricKind): string {
  const text = `${kind.kind} ${kind.label} ${kind.category ?? ''}`.toLowerCase()
  if (/door|门/.test(text)) return 'doors'
  if (/window|窗/.test(text)) return 'windows'
  if (/frame|sheet|图框|title/.test(text)) return 'frames'
  if (/annotation|table|dimension|north|arrow|symbol|标识|符号|scale/.test(text)) return 'symbols'
  if (/plant|tree|shrub|bush|flower|盆栽|绿植|植物|花草|树木|乔木|灌木|草本/.test(text)) return 'plants'
  if (/bath|toilet|basin|shower|washbasin|wc|洗手间|马桶|洗手盆|淋浴|花洒|浴室/.test(text)) return 'bathroom'
  if (/kitchen|hob|sink|oven|fridge|refrigerator|灶台|灶具|水槽|厨房|冰箱|橱柜/.test(text)) return 'kitchen'
  if (/light|lamp|chandelier|吊灯|吸顶灯|台灯|灯具|灯/.test(text)) return 'lighting'
  if (/appliance|washing|washer|dryer|air condition|aircon|空调|洗衣|电器/.test(text)) return 'appliances'
  if (/column|pillar|柱/.test(text)) return 'columns'
  if (/elec|light|switch|socket|heating|radiator|plumb|sanitary|column|柱/.test(text)) return 'other'
  if (/stair|楼梯/.test(text)) return 'stairs'
  if (/sofa|couch|沙发/.test(text)) return 'plan-sofa'
  if (/armchair|chair|椅/.test(text)) return 'plan-chair'
  if (/table|desk|桌/.test(text)) return 'plan-table'
  if (/cabinet|wardrobe|柜/.test(text)) return 'plan-cabinet'
  if (/bed|床/.test(text)) return 'plan-bed'
  return 'furniture'
}

/**
 * What the drawing holds that is placed: its components and the models of its parametric objects
 * (a kind with its parameters: a radiator of 80 cm, one of 1.20 m), one list, by name, whoever
 * draws need not know the two apart (`entries.ts`). As a list or as pictures side by side
 * (`componentsView`), each with how many times it is placed (`componentPlacements` for a
 * component). A click puts one more on the pointer and a drag puts it down on the drawing, as from
 * the object library. Its buttons go through its placements one by one, make them placements of
 * another entry, open it to edit it (a component, filling the view; a model, its objects selected
 * together for the Properties panel to change them at once), and delete it with its placements
 * once the user has said yes. A component's name is renamed by a double-click; one placed nowhere
 * is faint, and the "路路路" menu deletes all of those at once. A selected placement highlights its
 * entry. What is on every sheet, a component too, is left out: it is not placed, and is edited from
 * the properties of a paper.
 */
export function Components() {
  const doc = useStore((s) => s.doc)
  // While something is dragged the drawing changes at every move: the pictures follow once it is let go.
  const drawn = useStore((s) => s.base ?? s.doc)
  const selection = useStore((s) => s.selection)
  const version = useExtensions((s) => s.version)
  const [search, setSearch] = useState('')
  const [openFolders, setOpenFolders] = useState<Set<string>>(() => new Set())
  const components = componentsOf(doc).filter((c) => !c.sheet)
  // Furniture imported before the white backing existed gets it now, once per drawing.
  const backed = useRef<string | null>(null)
  useEffect(() => {
    if (backed.current === doc.id) return
    backed.current = doc.id
    const ops = components
      .filter((component) => {
        const category = component.category ?? inferredCategory(component.name ?? '')
        return component.backing !== true && (category === 'furniture' || category.startsWith('plan-') || category.startsWith('elevation-'))
      })
      .map((component): Op => ({ op: 'update_node', id: component.id, patch: { backing: true } }))
    if (ops.length > 0) apply(ops)
  }, [doc.id])
  // Components filed as plain furniture before the shelves were split are put on the shelf their
  // name says, once per drawing, so the new folders have something in them.
  const classified = useRef<string | null>(null)
  useEffect(() => {
    if (classified.current === doc.id) return
    classified.current = doc.id
    const ops = components.flatMap((component): Op[] => {
      const now = component.category
      if (now !== undefined && !['furniture', 'other', 'plan-other', 'elevation-other'].includes(now)) return []
      const next = inferredCategory(component.name ?? '')
      return next === now || next === 'other' ? [] : [{ op: 'update_node', id: component.id, patch: { category: next } }]
    })
    if (ops.length > 0) apply(ops)
  }, [doc.id])
  const models = modelsOf(doc)
  const needle = search.trim()
  const words = searchable(search).split(/\s+/).filter(Boolean)
  const pictures = useMemo(() => new Map(componentsOf(drawn).map((c) => [c.id, svgUrl(toSVG(drawn, c.id, registry))])), [drawn, version])
  const modelPictures = useMemo(
    () =>
      new Map(
        modelsOf(drawn).map((m) => {
          const kind = registry.parametric.get(m.kind)
          return [m.key, kind ? parametricPicture(kind, m.props) : '']
        }),
      ),
    [drawn, version],
  )
  const kindPictures = useMemo(() => new Map([...registry.parametric.values()].map((kind) => [kind.kind, parametricPicture(kind)])), [version])
  const placed = useMemo(() => componentPlacements(drawn), [drawn])
  const unused = components.filter((c) => !placed.get(c.id)).length
  const chosen = new Set(selection.flatMap((id) => entryOf(doc.nodes[id]) ?? []))
  const browsing = useWindows((s) => s.browsing?.entry)
  const listed = [
    ...components.map((component) => {
      const name = component.name ?? component.id
      return { entry: component.id, name, model: undefined as Variant | undefined, kind: undefined as ParametricKind | undefined, shelf: component.category ?? inferredCategory(name) }
    }),
    ...models.map((model) => {
      const kind = model.kind
      const entry = modelEntry(model)
      const name = entryName(doc, entry)
      const shelf = kind.includes('door') ? 'doors' : kind.includes('window') ? 'windows' : inferredCategory(name)
      return { entry, name, model, kind: undefined as ParametricKind | undefined, shelf }
    }),
    ...[...registry.parametric.values()].map((kind) => ({
      entry: `kind:${kind.kind}`,
      name: t(kind.label),
      model: undefined as Variant | undefined,
      kind,
      shelf: kindShelf(kind),
    })),
  ]
    .filter((one) => words.every((word) => searchable(one.name).includes(word)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const action = (
    <MoreMenu
      title={t('More actions')}
      actions={[
        { label: t('Open the component library'), icon: <Maximize2 size={14} />, run: () => useWindows.setState({ componentLibraryOpen: true }) },
        { label: t('Import a DXF as a component…'), icon: <Upload size={14} />, run: importDxfAsComponent },
        { label: t('Import a DXF, a component for each block in it…'), icon: <Ungroup size={14} />, run: importDxfSeparately },
        { label: t('Import DXF files as components…'), icon: <Files size={14} />, run: importDxfComponents },
        { label: t('Delete unused components'), icon: <Trash2 size={14} />, disabled: unused === 0, run: deleteUnusedComponents },
      ]}
    />
  )
  const place = t('Click, then click on the drawing to place it, or drag it onto the drawing')
  /** A row or a tile: what it is, the picture and the name first; how many times it is placed; what can be done to it. */
  const row = ({ entry: id, name, model, kind, shelf }: (typeof listed)[number]) => {
    const builtin = kind !== undefined
    const count = builtin ? 0 : model ? model.ids.length : (placed.get(id) ?? 0)
    const picture = builtin ? kindPictures.get(kind.kind) : model ? modelPictures.get(model.key) : pictures.get(id)
    const put = builtin ? (carried = false) => setTool('place', { type: 'parametric', kind: kind.kind, carried }) : model ? placeModel(model) : placeComponent(id)
    return (
      <div
        key={id}
        className={`row clickable component-row${chosen.has(id) ? ' selected' : ''}${!builtin && count === 0 ? ' unused' : ''}`}
        title={builtin ? place : count === 0 ? `${t('Placed nowhere in the drawing')}\n\n${place}` : place}
        onClick={() => put()}
        // The first click of the double-click that renames it has put it on the pointer: it is taken off.
        onDoubleClick={() => setTool('select')}
        onPointerDown={(e) => carry(e, put)}
        onDragStart={(e) => e.preventDefault()}
      >
        {picture ? <img className="thumb" src={picture} alt="" draggable={false} /> : <i className="thumb" />}
        <span className="component-name">
          {/* A model is named by its kind and parameters, not by the user; a built-in is not renamed. */}
          {model || builtin ? <span className="editable">{name}</span> : <EditableText value={name} onChange={rename(id)} />}
          {!builtin && (
            <span className="faint uses" title={t('How many times it is placed')}>
              {count}
            </span>
          )}
        </span>
        <span className="component-actions">
          <span className="component-shelf" onClick={(e) => e.stopPropagation()}>
            {builtin || model ? (
              <span className="faint">{categoryName(shelf)}</span>
            ) : (
              <Select value={shelf} options={COMPONENT_CATEGORIES.map((one) => ({ value: one.id, label: t(one.name) }))} onChange={(next) => apply([{ op: 'update_node', id, patch: { category: next } }])} />
            )}
          </span>
          {/* An eye in a frame, not the eye that shows or hides: it goes through where the entry is placed. */}
          {!builtin && count > 0 && (
            <IconButton title={t('Go through its instances one by one')} active={browsing === id} onClick={() => (browsing === id ? stopBrowsing() : browseInstances(id))}>
              <ScanEye size={13} />
            </IconButton>
          )}
          {/* Two drawn twice over: its instances made instances of the other, for the tables to count them together. */}
          {!builtin && count > 0 && (
            <EntryChoice
              label={t('Replace its instances with another component')}
              exclude={(other) => other === id}
              pick={(to) => replaceInstances(id, to)}
              trigger={(open, shown) => (
                <IconButton title={t('Replace its instances with another component')} active={shown} onClick={open}>
                  <Replace size={13} />
                </IconButton>
              )}
            />
          )}
          {!builtin && (
            <>
              <IconButton title={model ? t('Select them all, to change them together') : t('Edit component')} onClick={() => (model ? editModel(id) : openComponent(id))}>
                <Pencil size={13} />
              </IconButton>
              <IconButton title={model ? t('Delete them all') : t('Delete component and its instances')} onClick={() => deleteEntry(id)}>
                <Trash2 size={13} />
              </IconButton>
            </>
          )}
        </span>
      </div>
    )
  }
  const any = components.length + models.length + registry.parametric.size > 0
  return (
    <section className="section untitled components-panel">
      <PanelActions>{action}</PanelActions>
      {!any && <p className="hint">{t('No components yet')}</p>}
      {any && (
        <input
          className="panel-search"
          type="search"
          placeholder={t('Search the components…')}
          aria-label={t('Search the components…')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && search && (e.stopPropagation(), setSearch(''))}
        />
      )}
      {any && listed.length === 0 && <p className="hint">{t('Nothing matches.')}</p>}
      {any && (
        <div className="panel-scroll">
          {COMPONENT_TYPE_FOLDERS.map((folder) => {
          const items = listed.filter((one) => folder.categories.includes(one.shelf))
          if (needle && items.length === 0) return null
          const open = needle !== '' || openFolders.has(folder.id)
          return (
            <div className="component-folder" key={folder.id}>
              <button
                type="button"
                className="component-folder-head"
                aria-expanded={open}
                onClick={() =>
                  setOpenFolders((was) => {
                    const next = new Set(was)
                    if (next.has(folder.id)) next.delete(folder.id)
                    else next.add(folder.id)
                    return next
                  })
                }
              >
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <span>{t(folder.name)}</span>
                <span className="faint">{items.length}</span>
              </button>
              {open && items.length === 0 && <p className="hint">{t('No components in this folder yet')}</p>}
              {open && items.length > 0 && items.map(row)}
            </div>
          )
          })}
        </div>
      )}
    </section>
  )
}

/**
 * The row a range selected with Shift starts from: the last one clicked without Shift, as in a
 * file manager. It is only a convenience of this list, so it is kept here and not in the store.
 */
let anchor: string | null = null

/** The height of a row of the Structure list, as `.row` in styles.css sets it: rows are laid out by it. */
const ROW_HEIGHT = 28
/** Rows drawn beyond those in sight, above and below, so that scrolling shows no gap. */
const OVERSCAN = 12

/** A row of the Structure list: a node, and how deep in opened groups it is; or one of the parts of a view (`part`), under it. */
interface Line {
  node: Node
  depth: number
  part?: ViewPart
  /** A view on another page that looks at the plan of this one: listed here too, its eye or its line being here. */
  foreign?: boolean
}

/** Whether a row opens to list what it holds under it: a group, and a view, whose parts are listed under it, then what is drawn on it. */
const opens = (_doc: Document, node: Node): boolean => node.type === 'group' || node.type === 'elevation' || node.type === 'camera'

/** The rows of the list, topmost first: what is in the container, each opened group followed by what it holds. */
function linesOf(doc: Document, container: string, open: ReadonlySet<string>): Line[] {
  const lines: Line[] = []
  const walk = (parent: string, depth: number) => {
    const children = childrenOf(doc, parent)
    for (let i = children.length - 1; i >= 0; i--) {
      const node = children[i]
      lines.push({ node, depth })
      if (!opens(doc, node) || !open.has(node.id)) continue
      // A view is one object, of two parts, which are not objects: listed to be picked, never moved nor removed apart.
      if (node.type === 'camera' || node.type === 'elevation') lines.push({ node, depth: depth + 1, part: 'line' }, { node, depth: depth + 1, part: 'view' })
      walk(node.id, depth + 1)
    }
  }
  // On a page, the views of other pages that look at its plan come first, as their eyes and lines
  // are drawn over it: the same objects as on their own pages, with their parts; what an elevation
  // holds is drawn with it, on its own page, and listed there only.
  if (doc.nodes[container]?.type === 'page') {
    for (const node of viewsLookingAt(doc, container)) {
      lines.push({ node, depth: 0, foreign: true })
      if (open.has(node.id)) lines.push({ node, depth: 1, part: 'line', foreign: true }, { node, depth: 1, part: 'view', foreign: true })
    }
  }
  walk(container, 0)
  return lines
}

/**
 * One object in the list; a group can be opened to list what it holds under it. Rows directly in
 * the container being edited can be selected. Any row can be dragged up or down, with the rest of
 * the selection, to change the stacking order, or into another group, or out of one: dropped on
 * the middle of a group's row it goes inside it, above or below a row it goes next to it, in
 * whatever holds that row.
 */
/**
 * `twists` says whether the list holds a group, whose row has an arrow to open it: only then do
 * the rows keep a column for it, so that a list without groups starts where the panel's title does.
 */
function ObjectRow({ node, depth, open, toggle, show, twists }: { node: Node; depth: number; open: boolean; toggle: () => void; show: () => void; twists: boolean }) {
  const doc = useStore((s) => s.doc)
  const scope = useStore((s) => s.scope)
  const selection = useStore((s) => s.selection)
  const top = node.parent === scope
  const selected = top && selection.includes(node.id)
  const layer = node.layer === undefined ? undefined : doc.layers[node.layer]
  /** The name of the locked layer it is on, if it is. */
  const layerLock = layer?.locked ? layer.name : null

  /** Selects as a file manager does: a click picks one, Ctrl (or Cmd) adds or removes one, Shift takes everything from the last one clicked to this one. */
  const pick = (keys: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {}) => {
    // Something inside a group is reached by going into that group.
    if (!top) {
      anchor = node.id
      editComponent(node.parent!)
      return select([node.id])
    }
    const toggling = keys.ctrlKey || keys.metaKey
    // The rows in the order they are listed, topmost first.
    const listed = [...childrenOf(doc, scope)].reverse().map((n) => n.id)
    const from = anchor === null ? -1 : listed.indexOf(anchor)
    if (keys.shiftKey && from >= 0) {
      const to = listed.indexOf(node.id)
      const range = listed.slice(Math.min(from, to), Math.max(from, to) + 1)
      // With Ctrl as well, the range is added to what is selected instead of replacing it.
      return select(toggling ? [...new Set([...selection, ...range])] : range)
    }
    anchor = node.id
    select(toggling ? (selected ? selection.filter((id) => id !== node.id) : [...selection, node.id]) : [node.id])
  }

  // A selected row takes the whole selection along; any other is picked up on its own (one inside a
  // group without being selected, which would mean going into the group). The list is topmost
  // first, so dropped above a row, objects go just after it in the stacking order.
  const { drop, handlers } = useRowDrag(
    'objects',
    node.id,
    true,
    () => {
      if (selected) return selection
      if (!top) return [node.id]
      anchor = node.id
      select([node.id])
      return [node.id]
    },
    (ids, at) => {
      if (at === 'into') {
        placeIn(ids, node.id)
        // What went in is shown there.
        if (!open) show()
      } else placeIn(ids, node.parent!, { id: node.id, after: at === 'above' })
    },
    // A group, or a view (what is dropped in it is brought into its coordinates, `placeInOps`).
    node.type === 'group' || node.type === 'elevation',
    // A group is not dropped into what it holds.
    (ids) => {
      for (let up = node.parent; up; up = doc.nodes[up]?.parent ?? null) if (ids.includes(up)) return true
      return false
    },
  )

  return (
    <div
      className={`row clickable${selected ? ' selected' : ''}${drop ? ` drop-${drop}` : ''}`}
      style={{ paddingLeft: (twists ? 6 : 18) + depth * 14 }}
      onClick={(e) => pick(e)}
      onContextMenu={(e) => {
        e.preventDefault()
        if (!selected) pick()
        useStore.setState({ contextMenu: { x: e.clientX, y: e.clientY } })
      }}
      {...handlers}
    >
      {opens(doc, node) ? (
        <IconButton title={open ? t('Hide what is inside') : t('Show what is inside')} onClick={toggle}>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </IconButton>
      ) : (
        twists && <i className="twist" />
      )}
      <TypeIcon node={node} />
      <EditableText value={labelOf(doc, node)} onChange={rename(node.id)} />
      {/* Locked by its layer, it shows so, faintly: nothing else on the row says why it cannot be picked on the drawing. */}
      <IconButton
        title={node.locked ? t('Unlock') : layerLock ? t('Locked with its layer "{layer}" — unlock it in the Layers panel', { layer: layerLock }) : t('Lock so it cannot be selected or moved on the drawing')}
        on={node.locked === true}
        onClick={() => apply([{ op: 'update_node', id: node.id, patch: { locked: node.locked ? null : true } }])}
      >
        {node.locked || layerLock ? <Lock size={13} /> : <LockOpen size={13} />}
      </IconButton>
      <IconButton
        title={node.visible === false ? t('Show') : t('Hide')}
        on={node.visible === false}
        onClick={() => apply([{ op: 'update_node', id: node.id, patch: { visible: node.visible === false } }])}
      >
        {node.visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
      </IconButton>
    </div>
  )
}

/** What the parts of a view are called, as the sections of Properties that set them: a viewpoint's camera, an elevation's line of view, and the representation of either. */
const PARTS: Record<'camera' | 'elevation', Record<ViewPart, string>> = {
  camera: { line: msg('Camera'), view: msg('Representation') },
  elevation: { line: msg('Line of view'), view: msg('Representation') },
}

/**
 * A part of a view, under its row: a click selects the view, Properties opening on that part's
 * section (`selectViewPart`). Its line on the plan of another page is said so,
 * faint, with that page's name, and a click there goes to it.
 */
function PartRow({ node, part, depth, twists }: { node: NodeOf<'camera' | 'elevation'>; part: ViewPart; depth: number; twists: boolean }) {
  const doc = useStore((s) => s.doc)
  const scope = useStore((s) => s.scope)
  // The view selected whole (by its row, by its picture), both its parts are; picked by one, that one.
  const chosen = useStore((s) => s.selection.length === 1 && s.selection[0] === node.id && (s.viewPart === null || s.viewPart === part))
  // Each part is on a page, which may not be the one shown: its line on the page it looks at, its representation on its own.
  const here = rootOf(doc, scope)?.id
  const own = rootOf(doc, node.parent)?.id
  const page = part === 'line' ? lookedAt(doc, node) : own
  const elsewhere = page && page !== here ? doc.nodes[page] : undefined
  const pick = () => {
    if (own === here && node.parent !== scope) editComponent(node.parent!)
    selectViewPart(node.id, part)
    if (elsewhere) (part === 'line' ? zoomToViewMark : zoomToViewPicture)()
  }
  const Icon = part === 'view' ? Image : node.type === 'camera' ? Camera : MoveHorizontal
  return (
    <div
      className={`row clickable view-part${chosen ? ' selected' : ''}${elsewhere ? ' elsewhere' : ''}`}
      style={{ paddingLeft: (twists ? 6 : 18) + depth * 14 }}
      title={elsewhere ? t('On {page}: click to go there', { page: labelOf(doc, elsewhere) }) : undefined}
      onClick={pick}
      onContextMenu={(e) => {
        e.preventDefault()
        pick()
        useStore.setState({ contextMenu: { x: e.clientX, y: e.clientY } })
      }}
    >
      {twists && <i className="twist" />}
      <Icon size={13} className="type-icon" aria-hidden />
      <span className="view-part-name">{t(PARTS[node.type][part])}</span>
      {elsewhere && <span className="view-part-page">{labelOf(doc, elsewhere)}</span>}
    </div>
  )
}

/**
 * A view of another page that looks at the plan of this one, at the top of its list: the same object
 * as on its own page, whose name says where that is. A click selects it, here, where its eye or its
 * line is; it is moved in the order of its own page, not here.
 */
function ForeignViewRow({ node, open, toggle }: { node: Node; open: boolean; toggle: () => void }) {
  const doc = useStore((s) => s.doc)
  const selected = useStore((s) => s.selection.includes(node.id))
  const own = rootOf(doc, node.parent)
  return (
    <div
      className={`row clickable foreign-view${selected ? ' selected' : ''}`}
      style={{ paddingLeft: 6 }}
      title={own ? t('Drawn on {page}, looking at the plan of this page', { page: labelOf(doc, own) }) : undefined}
      onClick={() => select([node.id])}
      onContextMenu={(e) => {
        e.preventDefault()
        if (!selected) select([node.id])
        useStore.setState({ contextMenu: { x: e.clientX, y: e.clientY } })
      }}
    >
      <IconButton title={open ? t('Hide what is inside') : t('Show what is inside')} onClick={toggle}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </IconButton>
      <TypeIcon node={node} />
      <span className="view-part-name">{labelOf(doc, node)}</span>
      {own && <span className="view-part-page">{labelOf(doc, own)}</span>}
    </div>
  )
}

/**
 * What is on the page (or in the component or group) being edited, topmost first. Only the rows in
 * sight are laid out, in a list as tall as all of them: a drawing imported from a DXF can hold
 * tens of thousands of objects in one container, and laying them all out took seconds after every
 * change.
 */
export function Objects() {
  const doc = useStore((s) => s.doc)
  const scope = useStore((s) => s.scope)
  const selection = useStore((s) => s.selection)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const lines = useMemo(() => linesOf(doc, scope, open), [doc, scope, open])
  const twists = useMemo(() => lines.some((line) => opens(doc, line.node)), [lines, doc])
  const latest = useRef(lines)
  latest.current = lines
  const list = useRef<HTMLDivElement>(null)
  const [sight, setSight] = useState({ first: 0, last: 40 })

  /** The rows in sight, from where the list lies in the panel's scroll, and where the list's top is. */
  const measure = () => {
    const scroller = list.current?.closest<HTMLElement>('.dock-panel')
    if (!list.current || !scroller) return null
    const top = list.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    return { scroller, top, first: Math.floor(-top / ROW_HEIGHT), last: Math.ceil((scroller.clientHeight - top) / ROW_HEIGHT) }
  }

  // Read again as the panel scrolls, and as it is resized or shown (hidden, it measures nothing).
  useLayoutEffect(() => {
    const scroller = list.current?.closest<HTMLElement>('.dock-panel')
    if (!scroller) return
    const update = () => {
      const now = measure()
      if (now) setSight((was) => (was.first === now.first && was.last === now.last ? was : { first: now.first, last: now.last }))
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    const resized = new ResizeObserver(update)
    resized.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', update)
      resized.disconnect()
    }
  }, [])

  // What is selected on the drawing is scrolled to, however far down, unless some of the selection
  // is in sight already (as when it was picked in the list, where a range picked with Shift must
  // not jump back to its start).
  useEffect(() => {
    const now = measure()
    const chosen = new Set(selection)
    if (!now || chosen.size === 0 || now.scroller.clientHeight === 0) return
    const rows = latest.current
    for (let i = Math.max(0, now.first); i < Math.min(rows.length, now.last); i++) if (chosen.has(rows[i].node.id)) return
    const index = rows.findIndex((line) => chosen.has(line.node.id))
    if (index >= 0) now.scroller.scrollTop += now.top + index * ROW_HEIGHT - (now.scroller.clientHeight - ROW_HEIGHT) / 2
  }, [selection, scope])

  const from = Math.max(0, sight.first - OVERSCAN)
  const to = Math.min(lines.length, Math.max(sight.last, 0) + OVERSCAN)
  const toggle = (id: string) => () =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <section className="section untitled">
      {lines.length === 0 && <p className="hint">{t('Nothing drawn yet')}</p>}
      <div ref={list} style={{ height: lines.length * ROW_HEIGHT, paddingTop: from * ROW_HEIGHT, boxSizing: 'border-box' }}>
        {lines.slice(from, to).map((line) =>
          line.part ? (
            <PartRow key={`${line.node.id}:${line.part}`} node={line.node as NodeOf<'camera' | 'elevation'>} part={line.part} depth={line.depth} twists={twists} />
          ) : line.foreign ? (
            <ForeignViewRow key={`${line.node.id}:here`} node={line.node} open={open.has(line.node.id)} toggle={toggle(line.node.id)} />
          ) : (
            <ObjectRow key={line.node.id} node={line.node} depth={line.depth} open={open.has(line.node.id)} toggle={toggle(line.node.id)} show={() => setOpen((was) => new Set([...was, line.node.id]))} twists={twists} />
          ),
        )}
      </div>
    </section>
  )
}


