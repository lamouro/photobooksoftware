import type {
  Background,
  Book,
  Border,
  Box,
  FieldName,
  Id,
  Page,
  PageObject,
  Paragraph,
  PhotoFrame,
  Shape,
  Side,
  TextBox,
  Sheet,
} from '@photobook/core'
import {
  bleedBox,
  bounds,
  insideMargin,
  pageSheet,
  placePhoto,
  plainLook,
  sideOf,
} from '@photobook/core'
import { type EmojiPicture, type Fonts, layoutText, type TextFrame } from '@photobook/text'
import type { DrawingItem, PageDrawing, PhotoItem, ShapeItem } from './drawing.ts'
import { pageFields } from './fields.ts'
import { layoutBox } from './flow.ts'
import {
  grow,
  type Matrix,
  move,
  oval,
  multiply,
  type Path,
  placeBox,
  rectangle,
  rounded,
} from './geometry.ts'
import { notebookItems } from './notebook.ts'
import { shownLook } from './look.ts'
import { inGray } from './mono.ts'
import { patternItems } from './patterns.ts'

const shadows = {
  soft: { spread: 4, dx: 0, dy: 3 },
  strong: { spread: 3, dx: 2, dy: 5 },
}

function outline(object: PhotoFrame | Shape, by: number): Path {
  const box = grow({ x: 0, y: 0, width: object.width, height: object.height }, by)
  if (object.shape === 'oval') return oval(box)
  if (object.kind === 'shape' || object.shape === 'rectangle') return rectangle(box)
  const radius = (Math.min(object.width, object.height) * object.cornerRadius) / 100 + by
  return rounded(box, Math.min(Math.max(0, radius), box.width / 2, box.height / 2))
}

function borderItems(
  object: PhotoFrame | Shape,
  border: Border | null,
  matrix: Matrix,
): ShapeItem[] {
  if (!border?.width) return []
  const { color, position } = border
  const inside = position === 'inside'
  const width = inside ? Math.min(border.width, object.width / 2, object.height / 2) : border.width
  const path = outline(object, inside ? -width / 2 : width / 2)
  return [
    { kind: 'shape', objectId: object.id, matrix, path, fill: null, stroke: { color, width } },
  ]
}

function photoItems(book: Book, frame: PhotoFrame): DrawingItem[] {
  const matrix = placeBox(frame)
  const placed = { objectId: frame.id, matrix }
  const clip = outline(frame, 0)
  const photo = frame.photoId === null ? undefined : book.photos[frame.photoId]
  if (!photo) {
    const box = { x: 0, y: 0, width: frame.width, height: frame.height }
    const missingPhoto = frame.photoId !== null
    return [{ ...placed, kind: 'emptyFrame', path: clip, box, missingPhoto, editorOnly: true }]
  }
  const items: DrawingItem[] = []
  const { shadow, border, background, crop } = frame
  const look = shownLook(frame.look, photo)
  if (shadow) {
    const path = border?.position === 'outside' ? outline(frame, border.width) : clip
    items.push({
      ...placed,
      kind: 'shadow',
      path,
      ...shadows[shadow.kind],
      opacity: shadow.opacity,
    })
  }
  if (background && crop.fit === 'whole') {
    items.push({ ...placed, kind: 'shape', path: clip, fill: background, stroke: null })
  }
  const { picture } = placePhoto(photo, frame, crop)
  items.push({ ...placed, kind: 'photo', photoId: photo.id, clip, picture, look, opacity: 1 })
  return [...items, ...borderItems(frame, border, matrix)]
}

const emojiGrid = 32

const emojiItems = (
  { objectId, matrix }: Pick<ShapeItem, 'objectId' | 'matrix'>,
  { x, y, size, parts }: EmojiPicture,
): ShapeItem[] => {
  const scale = size / emojiGrid
  const placed = multiply(matrix, [scale, 0, 0, scale, x, y])
  return parts.map(({ color, stroke, path }) => ({
    kind: 'shape',
    objectId,
    matrix: placed,
    path: path as Path,
    fill: stroke === null ? color : null,
    stroke: stroke === null ? null : { color, width: stroke },
    inText: true,
  }))
}

function pictureInText(
  book: Book,
  placed: Pick<PhotoItem, 'objectId' | 'matrix'>,
  { photoId, ...box }: Box & { photoId: Id },
): PhotoItem[] {
  const photo = book.photos[photoId]
  const picture: Matrix = [box.width, 0, 0, box.height, box.x, box.y]
  const look = photo && shownLook(plainLook, photo)
  return look
    ? [{ ...placed, kind: 'photo', photoId, clip: rectangle(box), picture, look, opacity: 1 }]
    : []
}

function textItems(book: Book, page: Page, box: TextBox, fonts: Fonts): DrawingItem[] {
  const placed = { objectId: box.id, matrix: placeBox(box) }
  const area: Box = { x: 0, y: 0, width: box.width, height: box.height }
  const items: DrawingItem[] = []
  if (box.background) {
    items.push({
      ...placed,
      kind: 'shape',
      path: rectangle(area),
      fill: box.background,
      stroke: null,
    })
  }
  const { width, height, inset, columns, columnGap, verticalAlign } = box
  const frame: TextFrame = { width, height, inset, columns, columnGap, verticalAlign }
  const layout = layoutBox(book, page, box, fonts)
  const emoji = layout.lines.flatMap((line) => (line.fits ? line.emoji : []))
  items.push(
    { ...placed, kind: 'text', frame, ...layout },
    ...emoji.flatMap((picture) => emojiItems(placed, picture)),
    ...layout.lines.flatMap((line) =>
      line.fits && line.picture ? pictureInText(book, placed, line.picture) : [],
    ),
  )
  if (layout.overflow) items.push({ ...placed, kind: 'overflow', box: area, editorOnly: true })
  return items
}

function objectItems(book: Book, page: Page, object: PageObject, fonts: Fonts): DrawingItem[] {
  if (object.kind === 'photo') return photoItems(book, object)
  if (object.kind === 'text') return textItems(book, page, object, fonts)
  const placed = { kind: 'shape' as const, objectId: object.id, matrix: placeBox(object) }
  if (object.kind === 'shape') {
    return [
      { ...placed, path: outline(object, 0), fill: object.fill, stroke: null },
      ...borderItems(object, object.border, placed.matrix),
    ]
  }
  const path: Path = [
    ['M', 0, object.height / 2],
    ['L', object.width, object.height / 2],
  ]
  return [{ ...placed, path, fill: null, stroke: { color: object.color, width: object.thickness } }]
}

function backgroundItems(book: Book, background: Background | null, box: Box): DrawingItem[] {
  if (!background) return []
  if (background.kind === 'color') return patternItems('', [background.color], box)
  if (background.kind === 'pattern') return patternItems(background.pattern, background.colors, box)
  const photo = book.photos[background.photoId]
  const placed = { objectId: null, matrix: move(box.x, box.y) }
  const area = { ...box, x: 0, y: 0 }
  const clip = rectangle(area)
  if (!photo) {
    return [
      {
        ...placed,
        kind: 'emptyFrame',
        path: clip,
        box: area,
        missingPhoto: true,
        editorOnly: true,
      },
    ]
  }
  const { picture } = placePhoto(photo, box, background.crop)
  const opacity = 1 - background.fade
  return [{ ...placed, kind: 'photo', photoId: photo.id, clip, picture, look: plainLook, opacity }]
}

type MarginText = {
  field: FieldName
  edge: 'top' | 'bottom'
  align: 'left' | 'center' | 'right'
}

function marginTexts(
  { pageNumbers, header }: Book,
  { numberHidden }: Page,
  side: Side,
): MarginText[] {
  const { position, edge } = pageNumbers
  const shown = pageNumbers.shown && !numberHidden
  const outside = position === 'center' ? position : side
  const isShared = shown && header?.edge === edge
  const away = position === 'outside' && side === 'left' ? 'right' : 'left'
  return [
    ...(shown ? [{ field: 'pageNumber' as const, edge, align: outside }] : []),
    ...(header ? [{ ...header, align: isShared ? away : outside }] : []),
  ]
}

function marginItems(
  book: Book,
  page: Page,
  trim: Sheet['trim'],
  fonts: Fonts,
  { field, edge, align }: MarginText,
): DrawingItem[] {
  const margin = book.spec.profile.safeMargin
  const inside = insideMargin(book)
  const left = sideOf(book, page) === 'right' ? inside : margin
  const frame: TextFrame = {
    width: trim.width - inside - margin,
    height: trim.height - 2 * margin,
    inset: 0,
    columns: 1,
    columnGap: 0,
    verticalAlign: edge,
  }
  const styleId = page.numberStyleId ?? book.pageNumbers.styleId
  const paragraphs: Paragraph[] = [{ styleId, look: { align }, runs: [{ field }] }]
  const layout = layoutText(
    { id: '', paragraphs },
    book.styles,
    frame,
    fonts,
    pageFields(book, page),
  )
  const placed = { objectId: null, matrix: move(left, margin) }
  const items: DrawingItem[] = [{ ...placed, kind: 'text', frame, ...layout }]
  if (layout.overflow) {
    const box = { x: 0, y: 0, width: frame.width, height: frame.height }
    items.push({ ...placed, kind: 'overflow', box, editorOnly: true })
  }
  return items
}

function sharedObjects(book: Book, page: Page): { page: Page; object: PageObject }[] {
  const own = page.objects.map((object) => ({ page, object }))
  if (page.kind !== 'page') return own
  const side = sideOf(book, page)
  const facing =
    book.pages[book.pages.findIndex(({ id }) => id === page.id) + (side === 'left' ? 1 : -1)]
  if (!facing) return own
  const { width } = book.spec.trim
  const reach = book.spec.profile.bleed.inside + 0.01
  const across = facing.objects
    .map((object) => ({ ...object, x: object.x + (side === 'left' ? width : -width) }))
    .filter((object) => {
      const box = bounds(object)
      return side === 'left' ? box.x < width - reach : box.x + box.width > reach
    })
    .map((object) => ({ page: facing, object }))
  return side === 'left' ? [...own, ...across] : [...across, ...own]
}

export function describePage(
  book: Book,
  page: Page,
  fonts: Fonts,
  sheet: Sheet = pageSheet(book, page),
): PageDrawing {
  const { trim, bleed } = sheet
  const items = [
    ...backgroundItems(book, page.background ?? book.theme?.background ?? null, bleedBox(sheet)),
    ...notebookItems(book, page, trim, fonts),
    ...sharedObjects(book, page)
      .filter(({ object }) => !object.hidden)
      .flatMap(({ page: owner, object }) => objectItems(book, owner, object, fonts)),
    ...(page.kind !== 'page'
      ? []
      : marginTexts(book, page, sideOf(book, page)).flatMap((words) =>
          marginItems(book, page, trim, fonts, words),
        )),
  ]
  const isMono = page.kind === 'page' && book.spec.inside === 'mono'
  return { pageId: page.id, trim, bleed, items: isMono ? items.map(inGray) : items }
}
