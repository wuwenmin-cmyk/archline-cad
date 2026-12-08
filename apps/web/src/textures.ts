/** The textures a fill can be covered with: the ones that ship with the app, and the ones the user adds. */
export interface Texture {
  id: string
  name: string
  /** Where a built-in texture is served from. */
  file?: string
  /** The picture itself, for a texture the user added: a data: URL, so it travels with the drawing. */
  href?: string
  /** What one tile stands for, in mm. */
  width: number
  height: number
}

const BUILT_IN: Texture[] = [
  { id: 'wood-french-oak', name: '法式原木', file: 'textures/wood-french-oak.jpg', width: 1200, height: 845 },
  { id: 'wood-herringbone', name: '中古柚木 / 鱼骨拼', file: 'textures/wood-herringbone.jpg', width: 1800, height: 1568 },
  { id: 'wood-coffee-oak', name: '咖啡原木', file: 'textures/wood-coffee-oak.jpg', width: 1200, height: 1697 },
  { id: 'tile-lime-french', name: '法式莱姆石', file: 'textures/tile-lime-french.jpg', width: 800, height: 800 },
  { id: 'tile-grey-marble', name: '灰色大理石', file: 'textures/tile-grey-marble.jpg', width: 1200, height: 799 },
  { id: 'stone-lime', name: '中古莱姆石', file: 'textures/stone-lime.jpg', width: 600, height: 600 },
  // The nineteen below are CC0 material maps from Render a House, one metre per tile.
  { id: 'asphalt', name: '沥青', file: 'textures/asphalt.jpg', width: 1000, height: 1000 },
  { id: 'black-marble', name: '黑大理石', file: 'textures/black-marble.jpg', width: 1000, height: 1000 },
  { id: 'brick', name: '红砖', file: 'textures/brick.jpg', width: 1000, height: 1000 },
  { id: 'brushed-metal', name: '拉丝金属', file: 'textures/brushed-metal.jpg', width: 1000, height: 1000 },
  { id: 'concrete', name: '清水混凝土', file: 'textures/concrete.jpg', width: 1000, height: 1000 },
  { id: 'fabric', name: '布料', file: 'textures/fabric.jpg', width: 1000, height: 1000 },
  { id: 'grass', name: '草地', file: 'textures/grass.jpg', width: 1000, height: 1000 },
  { id: 'gravel', name: '砾石', file: 'textures/gravel.jpg', width: 1000, height: 1000 },
  { id: 'marble', name: '大理石', file: 'textures/marble.jpg', width: 1000, height: 1000 },
  { id: 'parquet', name: '拼花木地板', file: 'textures/parquet.jpg', width: 1000, height: 1000 },
  { id: 'plaster', name: '灰泥', file: 'textures/plaster.jpg', width: 1000, height: 1000 },
  { id: 'roof-tile', name: '屋面瓦', file: 'textures/roof-tile.jpg', width: 1000, height: 1000 },
  { id: 'stone-wall', name: '毛石墙', file: 'textures/stone-wall.jpg', width: 1000, height: 1000 },
  { id: 'terrazzo', name: '水磨石', file: 'textures/terrazzo.jpg', width: 1000, height: 1000 },
  { id: 'tile', name: '瓷砖', file: 'textures/tile.jpg', width: 1000, height: 1000 },
  { id: 'water', name: '水面', file: 'textures/water.jpg', width: 1000, height: 1000 },
  { id: 'white-brick', name: '白砖', file: 'textures/white-brick.jpg', width: 1000, height: 1000 },
  { id: 'wood', name: '木材', file: 'textures/wood.jpg', width: 1000, height: 1000 },
  { id: 'wood-floor', name: '木地板', file: 'textures/wood-floor.jpg', width: 1000, height: 1000 },
]

const STORAGE_KEY = 'opencalque.textures'
const hrefs = new Map<string, string>()

export function customTextures(): Texture[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((one): one is Texture => !!one && typeof one === 'object' && typeof one.id === 'string' && typeof one.href === 'string') : []
  } catch {
    return []
  }
}

export function textures(): Texture[] {
  return [...BUILT_IN, ...customTextures()]
}

/** A texture's picture: a built-in is fetched once and kept as a data: URL, so the drawing can carry it. */
export async function hrefOfTexture(texture: Texture): Promise<string> {
  if (texture.href) return texture.href
  const known = hrefs.get(texture.id)
  if (known) return known
  const file = texture.file ?? `textures/${texture.id}.jpg`
  const blob = await (await fetch(file)).blob()
  const href = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  hrefs.set(texture.id, href)
  return href
}

/** A picture the user chose, kept with the other added textures; its width starts at a metre. */
export async function addTextureFile(file: File): Promise<Texture> {
  const href = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  const size = await new Promise<{ width: number; height: number }>((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth || 1200, height: image.naturalHeight || 1200 })
    image.onerror = () => resolve({ width: 1200, height: 1200 })
    image.src = href
  })
  const width = 1200
  const texture: Texture = {
    id: `texture_${Date.now().toString(36)}`,
    name: file.name.replace(/\.[^.]+$/, ''),
    href,
    width,
    height: Math.max(1, Math.round((width * size.height) / size.width)),
  }
  try {
    const all = [...customTextures(), texture]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // A full storage only means the texture does not outlive the tab.
  }
  return texture
}

/** The pattern a texture is put on a fill with. */
export function texturePattern(texture: Texture, href: string, width = texture.width): {
  kind: 'Image'
  href: string
  asset: string
  spacing: number
  height: number
} {
  const ratio = texture.height / texture.width
  return { kind: 'Image', href, asset: texture.id, spacing: width, height: Math.max(1, Math.round(width * ratio)) }
}
