import { t } from './i18n'

/** A shelf a component or a model can be filed under. */
export interface ComponentCategory {
  id: string
  name: string
}

/** A folder of the Components panel, holding the shelves of one kind of thing. */
export interface ComponentFolder {
  id: string
  name: string
  categories: ComponentCategory[]
}

export const PLAN_CATEGORIES: ComponentCategory[] = [
  { id: 'plan-bed', name: 'Plan bed' },
  { id: 'plan-cabinet', name: 'Plan cabinet' },
  { id: 'plan-chair', name: 'Plan chair' },
  { id: 'plan-sofa', name: 'Plan sofa' },
  { id: 'plan-table', name: 'Plan table' },
  { id: 'plan-other', name: 'Plan other' },
]

export const ELEVATION_CATEGORIES: ComponentCategory[] = [
  { id: 'elevation-bed', name: 'Elevation bed' },
  { id: 'elevation-cabinet', name: 'Elevation cabinet' },
  { id: 'elevation-chair', name: 'Elevation chair' },
  { id: 'elevation-sofa', name: 'Elevation sofa' },
  { id: 'elevation-table', name: 'Elevation table' },
  { id: 'elevation-other', name: 'Elevation other' },
]

const EARLIER_CATEGORIES: ComponentCategory[] = [
  { id: 'furniture', name: 'Furniture' },
  { id: 'doors', name: 'Doors' },
  { id: 'windows', name: 'Windows' },
  { id: 'frames', name: 'Frames' },
  { id: 'symbols', name: 'Symbols' },
  { id: 'other', name: 'Other' },
]

/** The folders of the Components panel, and the shelves under each. */
export const COMPONENT_FOLDERS: ComponentFolder[] = [
  { id: 'plan', name: 'Plan furniture', categories: [...PLAN_CATEGORIES, EARLIER_CATEGORIES[0]] },
  { id: 'elevation', name: 'Elevation furniture', categories: ELEVATION_CATEGORIES },
  { id: 'openings', name: 'Openings', categories: [EARLIER_CATEGORIES[1], EARLIER_CATEGORIES[2], EARLIER_CATEGORIES[3]] },
  { id: 'symbols', name: 'Symbols', categories: [EARLIER_CATEGORIES[4]] },
  { id: 'other', name: 'Other', categories: [EARLIER_CATEGORIES[5]] },
]

/** The shelves that are not a kind of furniture: plants, the bathroom, the kitchen, lights, appliances. */
const SPECIAL_CATEGORIES: ComponentCategory[] = [
  { id: 'plants', name: 'Plants' },
  { id: 'bathroom', name: 'Bathroom' },
  { id: 'kitchen', name: 'Kitchen' },
  { id: 'lighting', name: 'Lighting objects' },
  { id: 'appliances', name: 'Appliances' },
  { id: 'columns', name: 'Columns' },
]

/** The folders the library is browsed in, by what the furniture is rather than by the view it is drawn in. */
export const COMPONENT_TYPE_FOLDERS: { id: string; name: string; categories: string[] }[] = [
  { id: 'beds', name: 'Beds', categories: ['plan-bed', 'elevation-bed'] },
  { id: 'tables', name: 'Furniture tables', categories: ['plan-table', 'elevation-table'] },
  { id: 'cabinets', name: 'Cabinets', categories: ['plan-cabinet', 'elevation-cabinet'] },
  { id: 'chairs', name: 'Chairs', categories: ['plan-chair', 'elevation-chair'] },
  { id: 'sofas', name: 'Sofas', categories: ['plan-sofa', 'elevation-sofa'] },
  { id: 'plants', name: 'Plants', categories: ['plants'] },
  { id: 'bathroom', name: 'Bathroom', categories: ['bathroom'] },
  { id: 'kitchen', name: 'Kitchen', categories: ['kitchen'] },
  { id: 'lighting', name: 'Lighting objects', categories: ['lighting'] },
  { id: 'appliances', name: 'Appliances', categories: ['appliances'] },
  { id: 'stairs', name: 'Stairs', categories: ['stairs'] },
  { id: 'other-furniture', name: 'Other furniture', categories: ['plan-other', 'elevation-other', 'furniture'] },
  { id: 'columns', name: 'Columns', categories: ['columns'] },
  { id: 'openings', name: 'Openings', categories: ['doors', 'windows', 'frames'] },
  { id: 'symbols', name: 'Symbols', categories: ['symbols'] },
  { id: 'other', name: 'Other', categories: ['other'] },
]

/** Every shelf, for the category picker of one entry. */
export const COMPONENT_CATEGORIES: ComponentCategory[] = [
  ...COMPONENT_FOLDERS.flatMap((folder) => folder.categories),
  ...SPECIAL_CATEGORIES,
  { id: 'stairs', name: 'Stairs' },
]

export const categoryName = (id: string): string => t(COMPONENT_CATEGORIES.find((one) => one.id === id)?.name ?? 'Other')

/** The folder a shelf belongs to. */
export const folderOfCategory = (id: string): ComponentFolder | undefined => COMPONENT_FOLDERS.find((folder) => folder.categories.some((one) => one.id === id))

/** What a name says the thing is, for an import that comes without a shelf of its own. */
export function inferredCategory(name: string): string {
  const lower = name.toLowerCase()
  if (/door|闂▅doorway/.test(lower)) return 'doors'
  if (/window|绐梶glazing/.test(lower)) return 'windows'
  if (/frame|sheet|鍥炬|鍥剧|title/.test(lower)) return 'frames'
  if (/symbol|mark|标识|符号|north|arrow|north arrow/.test(lower)) return 'symbols'
  if (/plant|tree|shrub|bush|flower|green|盆栽|绿植|植物|花草|树木|乔木|灌木|草本/.test(lower)) return 'plants'
  if (/bath|toilet|basin|shower|washbasin|wc|洗手间|马桶|洗手盆|淋浴|花洒|浴室/.test(lower)) return 'bathroom'
  if (/kitchen|hob|sink|oven|fridge|refrigerator|灶台|灶具|水槽|厨房|冰箱|橱柜/.test(lower)) return 'kitchen'
  if (/light|lamp|chandelier|吊灯|吸顶灯|台灯|灯具|灯/.test(lower)) return 'lighting'
  if (/appliance|washing|washer|dryer|air condition|aircon|空调|洗衣|电器/.test(lower)) return 'appliances'
  if (/column|pillar|柱/.test(lower)) return 'columns'
  if (/chair|table|sofa|bed|cabinet|desk|shelf|furniture|家具|椅|桌|沙发|床|柜|几|凳/.test(lower)) {
    const elevation = /elevation|front|section|立面|剖面|正立面|侧立面/.test(lower)
    const side = elevation ? 'elevation' : 'plan'
    if (/bed|床/.test(lower)) return `${side}-bed`
    if (/cabinet|wardrobe|cupboard|柜|衣柜/.test(lower)) return `${side}-cabinet`
    if (/chair|stool|椅|凳/.test(lower)) return `${side}-chair`
    if (/sofa|couch|沙发/.test(lower)) return `${side}-sofa`
    if (/table|desk|桌|几/.test(lower)) return `${side}-table`
    return `${side}-other`
  }
  return 'other'
}

