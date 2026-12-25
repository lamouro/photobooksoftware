import type {
  Album,
  Background,
  Book,
  BookSpec,
  Border,
  Chapter,
  Color,
  Crop,
  CustomLayout,
  Edges,
  FieldName,
  Guide,
  Guides,
  Issue,
  Notebook,
  Wall,
  LayoutShare,
  Line,
  Look,
  Note,
  Order,
  Page,
  PageNumbers,
  PageObject,
  Paragraph,
  ParagraphLook,
  Photo,
  PhotoFrame,
  PrinterProfile,
  Run,
  RunningHeader,
  Shadow,
  Shape,
  Story,
  TextBox,
  TextLook,
  TextStyle,
  Theme,
} from './book.ts'
import type { Change } from './change.ts'
import { points } from './units.ts'
import {
  either,
  type Guard,
  isFlag,
  isId,
  isListOf,
  isNumber,
  isOneOf,
  isPart,
  isRecordOf,
  isShape,
  isText,
  isWhole,
  orNull,
} from './guards.ts'

const name = isText(1000)
const length = isNumber(0)
const space = isNumber(0, 1000)
const isMoment: Guard<string> = (value): value is string =>
  typeof value === 'string' && Date.parse(value) >= 0 && new Date(value).toISOString() === value
const share = isNumber(0, 1)
const shift = isNumber(-1, 1)
const channel = isNumber(0, 255)
const ink = isNumber(0, 100)

const isColor: Guard<Color> = either(
  isShape({ space: isOneOf('rgb'), r: channel, g: channel, b: channel }),
  isShape({ space: isOneOf('cmyk'), c: ink, m: ink, y: ink, k: ink }),
)

const isCrop: Guard<Crop> = isShape({
  x: share,
  y: share,
  zoom: isNumber(1, 4),
  angle: isNumber(),
  quarterTurns: isOneOf(0, 1, 2, 3),
  flipX: isFlag,
  flipY: isFlag,
  fit: isOneOf('cover', 'whole'),
})

const isBackground: Guard<Background> = either(
  isShape({ kind: isOneOf('color'), color: isColor }),
  either(
    isShape({ kind: isOneOf('photo'), photoId: isId, fade: share, crop: isCrop }),
    isShape({ kind: isOneOf('pattern'), pattern: name, colors: isListOf(isColor, 100) }),
  ),
)

export const measureLimits = { page: 20 * points.in, cover: 60 * points.in, part: 10 * points.in }
const pageSide = isNumber(0, measureLimits.page)
const coverSide = isNumber(0, measureLimits.cover)
const part = isNumber(0, measureLimits.part)
const pageSize = isShape({ width: pageSide, height: pageSide })
const coverSize = isShape({ width: coverSide, height: coverSide })
const isEdges: Guard<Edges> = isShape({ top: part, bottom: part, outside: part, inside: part })
const isPaper = isOneOf('standard', 'premium', 'layflat')

const isSize = isOneOf(
  '5x5',
  '7x7',
  '8x10',
  '10x8',
  '12x12',
  '13x11',
  'trade-5x8',
  'trade-6x9',
  'trade-8x10',
  'notebook-5x8',
  'notebook-6x9',
  'notebook-8x10',
  'magazine',
  'wall',
)
const isCover = isOneOf('softcover', 'hardcover', 'dustjacket', 'layflat')

const profile = {
  id: isId,
  name,
  exportedPage: orNull(pageSize),
  bleed: isEdges,
  safeMargin: length,
  hardcoverSafeMargin: length,
  exportedCover: orNull(coverSize),
  spineWidth: orNull(part),
  flapWidth: orNull(part),
  hingeWidth: orNull(part),
  coverWrap: orNull(part),
  enteredFor: orNull(isShape({ pages: isWhole(0), paper: isPaper })),
  color: isOneOf('cmyk', 'rgb'),
  pageFileLimit: length,
  coverFileLimit: length,
  spreads: isFlag,
  cropMarks: isFlag,
}
export const isProfile: Guard<PrinterProfile> = isShape(profile, {
  bookPrinter: isFlag,
  magazineStep: isWhole(2, 64),
  measuredFor: isShape({ size: isSize, cover: isCover }),
})

export const isSpec: Guard<BookSpec> = isShape(
  { size: isSize, trim: coverSize, cover: isCover, paper: isPaper, profile: isProfile },
  { inside: isOneOf('color', 'mono') },
)

const isBorder: Guard<Border> = isShape({
  width: space,
  color: isColor,
  position: isOneOf('inside', 'outside'),
})
const isShadow: Guard<Shadow> = isShape({ kind: isOneOf('soft', 'strong'), opacity: share })
const isLook: Guard<Look> = isShape({
  filter: isOneOf('none', 'mono', 'warm', 'cool', 'faded'),
  brightness: shift,
  contrast: shift,
  warmth: shift,
  saturation: shift,
  enhance: share,
})

const base = {
  id: isId,
  x: isNumber(),
  y: isNumber(),
  width: length,
  height: length,
  angle: isNumber(),
  groupId: orNull(isId),
  locked: isFlag,
  hidden: isFlag,
  name: orNull(name),
}
const frame = {
  shape: isOneOf('rectangle', 'rounded', 'oval'),
  cornerRadius: isNumber(0, 50),
  border: orNull(isBorder),
  shadow: orNull(isShadow),
}
const isFrameStyle: Guard<Theme['frame']> = isShape(frame)
const isFrame: Guard<PhotoFrame> = isShape({
  ...base,
  ...frame,
  kind: isOneOf('photo'),
  photoId: orNull(isId),
  crop: isCrop,
  look: isLook,
  background: orNull(isColor),
  captionId: orNull(isId),
})
const isTextBox: Guard<TextBox> = isShape({
  ...base,
  kind: isOneOf('text'),
  storyId: isId,
  verticalAlign: isOneOf('top', 'middle', 'bottom'),
  inset: length,
  background: orNull(isColor),
  columns: isWhole(1, 100),
  columnGap: length,
})
const isDrawnShape: Guard<Shape> = isShape({
  ...base,
  kind: isOneOf('shape'),
  shape: isOneOf('rectangle', 'oval'),
  fill: orNull(isColor),
  border: orNull(isBorder),
})
const isLine: Guard<Line> = isShape({
  ...base,
  kind: isOneOf('line'),
  color: isColor,
  thickness: length,
})
export const isPageObject: Guard<PageObject> = either(
  either(isFrame, isTextBox),
  either(isDrawnShape, isLine),
)

const isGuide: Guard<Guide> = isShape({ axis: isOneOf('x', 'y'), at: isNumber() })
const isGuides: Guard<Guides> = isShape({
  all: isListOf(isGuide, 1000),
  locked: isFlag,
  grid: isShape({
    shown: isFlag,
    columns: isWhole(1, 100),
    rows: isWhole(1, 100),
    gap: space,
    margin: space,
  }),
})

const isPage: Guard<Page> = isShape(
  {
    id: isId,
    kind: isOneOf('page', 'cover', 'inside'),
    order: isWhole(0),
    layoutId: orNull(isId),
    background: orNull(isBackground),
    locked: isFlag,
    numberHidden: isFlag,
    objects: isListOf(isPageObject, 10_000),
  },
  {
    guides: isListOf(isGuide, 1000),
    spacing: isShape({ gap: space, margin: space }),
    tray: isListOf(isId),
    numberStyleId: orNull(isId),
    flaps: isRecordOf(isShape({ hidden: isFlag, left: isFlag, right: isFlag })),
  },
)

const textLook = {
  family: name,
  weight: isNumber(1, 1000),
  italic: isFlag,
  size: isNumber(0.1, 10_000),
  color: isColor,
  underline: isFlag,
  capitals: isFlag,
  baseline: isOneOf('normal', 'raised', 'lowered'),
  letterSpacing: isNumber(),
}
const paragraphLook = {
  align: isOneOf('left', 'center', 'right', 'justify'),
  lineSpacing: isNumber(0, 100),
  spaceBefore: space,
  spaceAfter: space,
  firstLineIndent: isNumber(-1000, 1000),
  list: isOneOf('none', 'bullet', 'number'),
}
const isTextLook: Guard<TextLook> = isShape(textLook)
const paragraphExtras = { newPage: isFlag }
const isParagraphLook: Guard<ParagraphLook> = isShape(paragraphLook, paragraphExtras)
export const isStyle: Guard<TextStyle> = isShape({
  id: isId,
  name,
  text: isTextLook,
  paragraph: isParagraphLook,
})
const isField = isOneOf<FieldName>(
  'bookTitle',
  'bookSubtitle',
  'author',
  'chapterName',
  'pageNumber',
  'photoDate',
  'photoCaption',
  'photoFileName',
  'contents',
  'issueNumber',
  'issueDate',
)
const runLook = { look: isPart(textLook) }
const isRun: Guard<Run> = either(
  isShape({ text: isText(5_000_000) }, runLook),
  isShape({ field: isField }, runLook),
)
const isParagraph: Guard<Paragraph> = isShape(
  { styleId: isId, runs: isListOf(isRun) },
  { look: isPart({ ...paragraphLook, ...paragraphExtras }), photoId: isId },
)
export const isStory: Guard<Story> = isShape(
  { id: isId, paragraphs: isListOf(isParagraph) },
  { addsPages: isFlag },
)

const photo = {
  id: isId,
  fingerprint: isId,
  name,
  sourceKind: isOneOf('file', 'google', 'phone', 'pdf'),
  sourcePath: orNull(isText(40_000)),
  width: length,
  height: length,
  takenAt: orNull(isText(100)),
  dateFrom: orNull(isOneOf('photo', 'sidecar', 'filename', 'file', 'person')),
  location: orNull(isShape({ latitude: isNumber(-90, 90), longitude: isNumber(-180, 180) })),
  caption: isText(100_000),
  rating: isNumber(0, 5),
  favorite: isFlag,
  hidden: isFlag,
  analysis: orNull(
    isShape(
      {
        sharpness: isNumber(),
        brightness: isNumber(),
        lookalike: name,
        faces: isListOf(
          isShape({ x: isNumber(), y: isNumber(), width: length, height: length }),
          10_000,
        ),
      },
      {
        detail: isShape({ x: share, y: share }),
        tones: isShape({
          low: channel,
          high: channel,
          middle: channel,
          red: isNumber(0, 10),
          blue: isNumber(0, 10),
        }),
      },
    ),
  ),
}
const photoExtras = {
  addedAt: isText(100),
  camera: name,
  tags: isListOf(name, 1000),
  fromRawPreview: isFlag,
  sourceFile: isShape({ bytes: length, modified: isNumber(-1e15, 1e15) }),
  enhance: share,
  aiScore: isShape({ score: isNumber(0, 100), reason: name }),
  aiTried: isFlag,
}
export const isPhoto: Guard<Photo> = isShape(photo, photoExtras)

export const isTheme: Guard<Theme> = isShape(
  {
    id: isId,
    name,
    colors: isListOf(isColor, 100),
    background: orNull(isBackground),
    frame: isFrameStyle,
    gap: space,
    layoutIds: isListOf(isId),
  },
  { margin: space, styles: isListOf(isStyle, 1000) },
)
const isAlbum: Guard<Album> = isShape({ id: isId, name, photoIds: isListOf(isId) })
const isChapter: Guard<Chapter> = isShape({ id: isId, name, startPageId: isId }, { storyId: isId })
const isNote: Guard<Note> = isShape({ id: isId, pageId: isId, text: isText(1_000_000) })
const isOrder: Guard<Order> = isShape({ id: isId, number: name, placedOn: isText(100) })
const isPageNumbers: Guard<PageNumbers> = isShape({
  shown: isFlag,
  position: isOneOf('outside', 'center'),
  edge: isOneOf('top', 'bottom'),
  start: isWhole(-1_000_000, 1_000_000),
  styleId: isId,
})

const isHeader: Guard<RunningHeader> = isShape({
  field: isOneOf('bookTitle', 'chapterName'),
  edge: isOneOf('top', 'bottom'),
})

const isIssue: Guard<Issue> = isShape({ number: name, date: name })

const isDate: Guard<string> = (value): value is string =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && isMoment(`${value}T00:00:00.000Z`)
const isNotebookPaper: Guard<Notebook> = isShape({
  design: isOneOf('blank', 'lined', 'dotted', 'grid', 'week', 'diary'),
  spacing: isNumber(4, 144),
  margin: length,
  color: isColor,
  startsOn: orNull(isDate),
})

const isWall: Guard<Wall> = isShape({
  edge: isOneOf('none', 'wrap', 'mirror', 'color'),
  depth: isNumber(0, 180),
  turn: isNumber(0, 108),
  color: isColor,
})

const isShare: Guard<LayoutShare> = (value): value is LayoutShare =>
  isListOf(isNumber(-10, 10), 4)(value) && value.length === 4
const slot = {
  on: isOneOf('page'),
  box: isShare,
  bleed: isFlag,
  angle: isNumber(-360, 360),
  overlaps: isFlag,
}
export const isCustomLayout: Guard<CustomLayout> = isShape({
  id: isId,
  name: isText(200),
  kind: isOneOf('page'),
  favorite: isFlag,
  slots: isListOf(
    either(
      isShape({ ...slot, kind: isOneOf('photo'), frame: orNull(isFrameStyle) }),
      isShape({
        ...slot,
        kind: isOneOf('text'),
        styleId: isId,
        fields: isListOf(isField, 10),
        captionOf: orNull(isWhole(0, 100)),
        panel: isFlag,
        align: orNull(isOneOf('left', 'center', 'right')),
        verticalAlign: isOneOf('top', 'middle', 'bottom'),
        columns: isWhole(1, 4),
      }),
    ),
    100,
  ),
})

const extras = {
  guides: isGuides,
  header: orNull(isHeader),
  layouts: isListOf(isCustomLayout, 1000),
  endpapers: orNull(isColor),
  issue: isIssue,
  notebook: isNotebookPaper,
  wall: isWall,
  insideCovers: isShape({ front: isPage, back: isPage }),
  acceptedWarnings: isRecordOf(isText(100)),
  orders: isListOf(isOrder, 1000),
  aiTexts: isRecordOf(isText(5_000_000)),
}
const values = {
  title: name,
  subtitle: name,
  author: name,
  spec: isSpec,
  theme: orNull(isTheme),
  albums: isListOf(isAlbum),
  chapters: isListOf(isChapter),
  notes: isListOf(isNote),
  pageNumbers: isPageNumbers,
  cover: isPage,
}

export const isChange: Guard<Change> = isShape({
  values: isPart({ ...values, ...extras }),
  styles: isRecordOf(orNull(isStyle)),
  stories: isRecordOf(orNull(isStory)),
  photos: isRecordOf(orNull(isPart({ ...photo, ...photoExtras }))),
  pages: isRecordOf(orNull(isPage)),
  pageIds: orNull(isListOf(isId, 10_000)),
})

export const isBook: Guard<Book> = isShape(
  {
    ...values,
    id: isId,
    createdAt: isMoment,
    changedAt: isMoment,
    styles: isRecordOf(isStyle),
    stories: isRecordOf(isStory),
    photos: isRecordOf(isPhoto),
    pages: isListOf(isPage, 10_000),
  },
  extras,
)
