export type Id = string
export type Point = { x: number; y: number }
export type Box = { x: number; y: number; width: number; height: number }
export type Edges = { top: number; bottom: number; outside: number; inside: number }

export type Color =
  | { space: 'rgb'; r: number; g: number; b: number }
  | { space: 'cmyk'; c: number; m: number; y: number; k: number }

export type CoverType = 'softcover' | 'hardcover' | 'dustjacket' | 'layflat'
export type Paper = 'standard' | 'premium' | 'layflat'
export type PhotoSizeId = '5x5' | '7x7' | '8x10' | '10x8' | '12x12' | '13x11'
export type TradeSizeId = 'trade-5x8' | 'trade-6x9' | 'trade-8x10'
export type NotebookSizeId = 'notebook-5x8' | 'notebook-6x9' | 'notebook-8x10'
export type SizeId = PhotoSizeId | TradeSizeId | NotebookSizeId | 'magazine' | 'wall'
export type Inside = 'color' | 'mono'

export type PrinterProfile = {
  id: Id
  name: string
  exportedPage: { width: number; height: number } | null
  bleed: Edges
  safeMargin: number
  hardcoverSafeMargin: number
  exportedCover: { width: number; height: number } | null
  spineWidth: number | null
  flapWidth: number | null
  hingeWidth: number | null
  coverWrap: number | null
  enteredFor: { pages: number; paper: Paper } | null
  measuredFor?: { size: SizeId; cover: CoverType }
  color: 'cmyk' | 'rgb'
  pageFileLimit: number
  coverFileLimit: number
  spreads: boolean
  cropMarks: boolean
  bookPrinter?: boolean
  magazineStep?: number
}

export type BookSpec = {
  size: SizeId
  trim: { width: number; height: number }
  cover: CoverType
  paper: Paper
  profile: PrinterProfile
  inside?: Inside
}

export type Background =
  | { kind: 'color'; color: Color }
  | { kind: 'photo'; photoId: Id; fade: number; crop: Crop }
  | { kind: 'pattern'; pattern: string; colors: Color[] }

export type Side = 'left' | 'right'
export type PageKind = 'page' | 'cover' | 'inside'
export type Spacing = { gap: number; margin: number }

export type Page = {
  id: Id
  kind: PageKind
  order: number
  layoutId: Id | null
  background: Background | null
  locked: boolean
  numberHidden: boolean
  spacing?: Spacing
  tray?: Id[]
  numberStyleId?: Id | null
  flaps?: Record<Id, Flapped>
  objects: PageObject[]
  guides?: Guide[]
}

export type Flapped = { hidden: boolean; left: boolean; right: boolean }

export type Guide = { axis: 'x' | 'y'; at: number }
export type Grid = { shown: boolean; columns: number; rows: number; gap: number; margin: number }
export type Guides = { all: Guide[]; locked: boolean; grid: Grid }

export type Crop = {
  x: number
  y: number
  zoom: number
  angle: number
  quarterTurns: 0 | 1 | 2 | 3
  flipX: boolean
  flipY: boolean
  fit: 'cover' | 'whole'
}

export type Look = {
  filter: 'none' | 'mono' | 'warm' | 'cool' | 'faded'
  brightness: number
  contrast: number
  warmth: number
  saturation: number
  enhance: number
}

type ObjectBase = Box & {
  id: Id
  angle: number
  groupId: Id | null
  locked: boolean
  hidden: boolean
  name: string | null
}

export type Shadow = { kind: 'soft' | 'strong'; opacity: number }
export type Border = { width: number; color: Color; position: 'inside' | 'outside' }

export type PhotoFrame = ObjectBase & {
  kind: 'photo'
  photoId: Id | null
  crop: Crop
  shape: 'rectangle' | 'rounded' | 'oval'
  cornerRadius: number
  border: Border | null
  shadow: Shadow | null
  look: Look
  background: Color | null
  captionId: Id | null
}

export type TextBox = ObjectBase & {
  kind: 'text'
  storyId: Id
  verticalAlign: 'top' | 'middle' | 'bottom'
  inset: number
  background: Color | null
  columns: number
  columnGap: number
}

export type Shape = ObjectBase & {
  kind: 'shape'
  shape: 'rectangle' | 'oval'
  fill: Color | null
  border: Border | null
}

export type Line = ObjectBase & { kind: 'line'; color: Color; thickness: number }

export type PageObject = PhotoFrame | TextBox | Shape | Line

export type TextLook = {
  family: string
  weight: number
  italic: boolean
  size: number
  color: Color
  underline: boolean
  capitals: boolean
  baseline: 'normal' | 'raised' | 'lowered'
  letterSpacing: number
}

export type ParagraphLook = {
  align: 'left' | 'center' | 'right' | 'justify'
  lineSpacing: number
  spaceBefore: number
  spaceAfter: number
  firstLineIndent: number
  list: 'none' | 'bullet' | 'number'
  newPage?: boolean
}

export type TextStyle = { id: Id; name: string; text: TextLook; paragraph: ParagraphLook }

export type FieldName =
  | 'bookTitle'
  | 'bookSubtitle'
  | 'author'
  | 'chapterName'
  | 'pageNumber'
  | 'photoDate'
  | 'photoCaption'
  | 'photoFileName'
  | 'contents'
  | 'issueNumber'
  | 'issueDate'

export type Run =
  { text: string; look?: Partial<TextLook> } | { field: FieldName; look?: Partial<TextLook> }
export type Paragraph = {
  styleId: Id
  look?: Partial<ParagraphLook>
  runs: Run[]
  photoId?: Id
}
export type Story = { id: Id; paragraphs: Paragraph[]; addsPages?: boolean }

export type PhotoSource = 'file' | 'google' | 'phone' | 'pdf'

export type Photo = {
  id: Id
  fingerprint: string
  name: string
  sourceKind: PhotoSource
  sourcePath: string | null
  width: number
  height: number
  takenAt: string | null
  dateFrom: 'photo' | 'sidecar' | 'filename' | 'file' | 'person' | null
  location: { latitude: number; longitude: number } | null
  caption: string
  rating: number
  favorite: boolean
  hidden: boolean
  analysis: PhotoAnalysis | null
  addedAt?: string
  camera?: string
  tags?: string[]
  fromRawPreview?: boolean
  sourceFile?: { bytes: number; modified: number }
  enhance?: number
  aiScore?: AiScore
  aiTried?: boolean
}

export type AiScore = { score: number; reason: string }

export type PhotoAnalysis = {
  sharpness: number
  brightness: number
  lookalike: string
  faces: Box[]
  detail?: Point
  tones?: Tones
}

export type Tones = { low: number; high: number; middle: number; red: number; blue: number }

export type Chapter = { id: Id; name: string; startPageId: Id; storyId?: Id }
export type Album = { id: Id; name: string; photoIds: Id[] }
export type Note = { id: Id; pageId: Id; text: string }
export type Order = { id: Id; number: string; placedOn: string }

export type PageNumbers = {
  shown: boolean
  position: 'outside' | 'center'
  edge: 'top' | 'bottom'
  start: number
  styleId: Id
}

export type Issue = { number: string; date: string }

export type Notebook = {
  design: 'blank' | 'lined' | 'dotted' | 'grid' | 'week' | 'diary'
  spacing: number
  margin: number
  color: Color
  startsOn: string | null
}

export type Wall = {
  edge: 'none' | 'wrap' | 'mirror' | 'color'
  depth: number
  turn: number
  color: Color
}

export type RunningHeader = { field: 'bookTitle' | 'chapterName'; edge: 'top' | 'bottom' }

export type LayoutArea = 'page' | 'left' | 'right' | 'both' | 'front' | 'back' | 'cover'
export type LayoutShare = [x: number, y: number, width: number, height: number]
type SlotBase = {
  on: LayoutArea
  box: LayoutShare
  bleed: boolean
  angle: number
  overlaps: boolean
}
export type PhotoSlot = SlotBase & {
  kind: 'photo'
  frame: Partial<Pick<PhotoFrame, 'shape' | 'cornerRadius' | 'border' | 'shadow'>> | null
}
export type TextSlot = SlotBase & {
  kind: 'text'
  styleId: Id
  fields: FieldName[]
  captionOf: number | null
  panel: boolean
  align: 'left' | 'center' | 'right' | null
  verticalAlign: TextBox['verticalAlign']
  columns: number
}
export type LayoutSlot = PhotoSlot | TextSlot
export type LayoutKind = 'page' | 'spread' | 'cover'
export type Layout = { id: Id; name: string; kind: LayoutKind; slots: LayoutSlot[] }
export type CustomLayout = Layout & { kind: 'page'; favorite: boolean }

export type Theme = {
  id: Id
  name: string
  colors: Color[]
  background: Background | null
  frame: Pick<PhotoFrame, 'shape' | 'cornerRadius' | 'border' | 'shadow'>
  gap: number
  layoutIds: Id[]
  margin?: number
  styles?: TextStyle[]
}

export type Book = {
  id: Id
  title: string
  subtitle: string
  author: string
  createdAt: string
  changedAt: string
  spec: BookSpec
  theme: Theme | null
  styles: Record<Id, TextStyle>
  stories: Record<Id, Story>
  photos: Record<Id, Photo>
  albums: Album[]
  chapters: Chapter[]
  notes: Note[]
  pageNumbers: PageNumbers
  cover: Page
  pages: Page[]
  guides?: Guides
  acceptedWarnings?: Record<Id, string>
  orders?: Order[]
  aiTexts?: Record<Id, string>
  header?: RunningHeader | null
  layouts?: CustomLayout[]
  endpapers?: Color | null
  issue?: Issue
  notebook?: Notebook
  wall?: Wall
  insideCovers?: { front: Page; back: Page }
}
