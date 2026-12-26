import type {
  Book,
  Box,
  Color,
  Crop,
  Id,
  Look,
  PageObject,
  Photo,
  PhotoFrame,
  Point,
  Shape,
  Story,
  TextBox,
} from './book.ts'
import { moveObjects } from './arrange.ts'
import { around, bounds, center, holds, touches } from './boxes.ts'
import type { Command } from './commands.ts'
import { newId } from './create.ts'
import { photoPart, plainCrop } from './crop.ts'
import { apply, placeBox } from './matrix.ts'
import { allPages } from './change.ts'
import { sheetOf } from './cover.ts'
import { bleedBox } from './sheet.ts'
import {
  type ObjectChanges,
  pageLeft,
  pageUnder,
  printedBox,
  safeBox,
  type Spread,
  spreadObjects,
  spreadPages,
  trimBox,
} from './spread.ts'
import { frameCrop } from './auto-crop.ts'
import { bindingLoss, foldIn, keepFaces, smartCrop } from './smart-crop.ts'

export const plainLook: Look = {
  filter: 'none',
  brightness: 0,
  contrast: 0,
  warmth: 0,
  saturation: 0,
  enhance: 0,
}

export const usualEnhance = 0.7

export const isAnalysed = ({ analysis }: Photo): boolean => Boolean(analysis?.tones)

export const lookFor = (photo: Photo | undefined, look = plainLook): Look => ({
  ...look,
  enhance: photo?.enhance ?? 0,
})

const black: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
const gray: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 20 }

const base = (box: Box) => ({
  ...box,
  id: newId(),
  angle: 0,
  groupId: null,
  locked: false,
  hidden: false,
  name: null,
})

const newFrame = (book: Book, box: Box, photoId: Id | null, crop = plainCrop): PhotoFrame => ({
  ...base(box),
  kind: 'photo',
  photoId,
  crop,
  shape: 'rectangle',
  cornerRadius: 0,
  border: null,
  shadow: null,
  look: lookFor(photoId === null ? undefined : book.photos[photoId]),
  background: null,
  captionId: null,
  ...book.theme?.frame,
})

export type NewKind = 'photo' | 'text' | 'rectangle' | 'oval' | 'line'
export type Added = { commands: Command[]; ids: Id[] }

export function addObject(book: Book, spread: Spread, kind: NewKind, at?: Point): Added {
  const page = at ? pageUnder(spread, at.x) : (spread.right ?? pageUnder(spread, -1))
  const safe = safeBox(book, page)
  const middle = at ?? center(safe)
  const width = safe.width / 2
  const height = {
    photo: (width * 2) / 3,
    text: width / 3,
    rectangle: width,
    oval: width,
    line: 1,
  }[kind]
  const box = {
    x: middle.x - width / 2 - pageLeft(book, page),
    y: middle.y - height / 2,
    width,
    height,
  }
  const story: Story = { id: newId(), paragraphs: [{ styleId: 'body', runs: [] }] }
  const make = (): PageObject => {
    if (kind === 'photo') return newFrame(book, box, null)
    if (kind === 'line') return { ...base(box), kind, color: black, thickness: 1 }
    if (kind === 'text') {
      const text: TextBox = {
        ...base(box),
        kind,
        storyId: story.id,
        verticalAlign: 'top',
        inset: 0,
        background: null,
        columns: 1,
        columnGap: 12,
      }
      return text
    }
    const shape: Shape = { ...base(box), kind: 'shape', shape: kind, fill: gray, border: null }
    return shape
  }
  const object = make()
  return {
    ids: [object.id],
    commands: [
      ...(kind === 'text' ? [{ type: 'putStories' as const, stories: [story] }] : []),
      { type: 'addObjects', pageId: page.id, objects: [object] },
    ],
  }
}

const isEmpty = (object: PageObject) => object.kind === 'photo' && object.photoId === null

export function frameAt(book: Book, spread: Spread, point: Point): PhotoFrame | null {
  const found = spreadObjects(book, spread).findLast(
    ({ object }) =>
      object.kind === 'photo' && !object.hidden && !object.locked && holds(object, point),
  )?.object
  return found?.kind === 'photo' ? found : null
}

const inside = (value: number, start: number, room: number) =>
  Math.min(Math.max(value, start), start + room)

function frameForPhoto(book: Book, spread: Spread, photoId: Id, at: Point) {
  const page = pageUnder(spread, at.x)
  const trim = trimBox(book, page)
  const photo = book.photos[photoId]!
  const { width, height } = photo
  const scale = Math.min(trim.width, trim.height) / 2 / Math.max(width, height)
  const size = { width: width * scale, height: height * scale }
  const box = {
    x: inside(at.x - size.width / 2, trim.x, trim.width - size.width) - trim.x,
    y: inside(at.y - size.height / 2, trim.y, trim.height - size.height),
    ...size,
  }
  return { pageId: page.id, frame: newFrame(book, box, photoId, smartCrop(photo, box)) }
}

export function cropOn(book: Book, spread: Spread, id: Id, photo: Photo): Crop {
  const page = spreadPages(spread).find(({ objects }) => objects.some((item) => item.id === id))
  const frame = page?.objects.find((item) => item.id === id)
  return page && frame?.kind === 'photo' ? frameCrop(book, page, frame, photo) : plainCrop
}

export function dropPhotos(
  book: Book,
  spread: Spread,
  dropped: Id[],
  at: Point,
  target: Id | null = frameAt(book, spread, at)?.id ?? null,
): Added {
  const photoIds = dropped.filter((id) => Object.hasOwn(book.photos, id))
  const objects = spreadObjects(book, spread)
  const owner = new Map(objects.map((placed) => [placed.object.id, placed]))
  const filled = target
    ? [
        target,
        ...objects
          .filter(({ object }) => object.id !== target && isEmpty(object) && !object.locked)
          .map(({ object }) => object.id),
      ]
    : []
  const added: Added = { commands: [], ids: [] }
  for (const [index, photoId] of photoIds.entries()) {
    const frameId = filled[index]
    const placed = frameId && owner.get(frameId)
    if (placed && placed.object.kind === 'photo') {
      const { pageId, object } = placed
      const photo = book.photos[photoId]!
      const crop = cropOn(book, spread, object.id, photo)
      added.ids.push(object.id)
      added.commands.push({
        type: 'changeObjects',
        pageId,
        objects: { [object.id]: { photoId, crop, look: lookFor(photo, object.look) } },
      })
    } else {
      const step = (index - filled.length) * 18
      const made = frameForPhoto(book, spread, photoId, { x: at.x + step, y: at.y + step })
      added.ids.push(made.frame.id)
      added.commands.push({ type: 'addObjects', pageId: made.pageId, objects: [made.frame] })
    }
  }
  return added
}

export function swapPhotos(
  book: Book,
  spread: Spread,
  first: Id,
  second: Id,
  other: Spread = spread,
): Command[] {
  const spreads = other === spread ? [spread] : [spread, other]
  const objects = spreads.flatMap((each) => spreadObjects(book, each))
  const frames = objects.flatMap(({ object, pageId }) =>
    object.kind === 'photo' && (object.id === first || object.id === second)
      ? [{ object, pageId }]
      : [],
  )
  const [a, b] = frames
  if (!a || !b) return []
  const give = ({ pageId, object }: typeof a, from: PhotoFrame): Command => {
    const { photoId } = from
    const photo = photoId ? book.photos[photoId] : undefined
    const crop = photo ? keepFaces(photo, object, from.crop, foldIn(book, object)) : from.crop
    const look = { ...object.look, enhance: from.look.enhance }
    return { type: 'changeObjects', pageId, objects: { [object.id]: { photoId, crop, look } } }
  }
  return [give(a, b.object), give(b, a.object)]
}

export function fillWith(book: Book, spread: Spread, id: Id, area: 'page' | 'spread'): Command[] {
  const from = spreadPages(spread).find((page) => page.objects.some((object) => object.id === id))
  const object = from?.objects.find((item) => item.id === id)
  if (!from || !object) return []
  const to = area === 'page' ? from : (spread.left ?? from)
  const printed = printedBox(book, spread)
  const box =
    area === 'page'
      ? bleedBox(sheetOf(book, from))
      : { ...printed, x: printed.x - pageLeft(book, to) }
  const photo = object.kind === 'photo' && object.photoId ? book.photos[object.photoId] : undefined
  const fold = area === 'spread' ? foldIn(book, printed) : null
  const crop = object.kind === 'photo' && photo && keepFaces(photo, box, object.crop, fold)
  const values = { ...box, angle: 0, groupId: null, ...(crop && { crop }) }
  if (from === to) {
    return [
      { type: 'changeObjects', pageId: from.id, objects: { [id]: values } },
      { type: 'reorderObjects', pageId: from.id, objectIds: [id], to: 0 },
    ]
  }
  const caption = object.kind === 'photo' ? { captionId: null } : {}
  return [
    { type: 'deleteObjects', pageId: from.id, objectIds: [id] },
    {
      type: 'addObjects',
      pageId: to.id,
      objects: [{ ...object, ...values, ...caption }],
      at: 0,
    },
  ]
}

export function withCaptions(book: Book, ids: Id[]): Id[] {
  const captions = allPages(book).flatMap((page) =>
    page.objects.flatMap((object) =>
      object.kind === 'photo' && object.captionId && ids.includes(object.id)
        ? [object.captionId]
        : [],
    ),
  )
  return [...new Set([...ids, ...captions])]
}

export function carryCaptions(objects: PageObject[], changes: ObjectChanges): ObjectChanges {
  const carried = objects.flatMap((photo) => {
    const { x, y, width, height } = changes[photo.id] ?? {}
    const caption =
      photo.kind === 'photo' && objects.find((object) => object.id === photo.captionId)
    const isMoved = (x !== undefined || y !== undefined) && (width ?? height) === undefined
    if (!isMoved || !caption || changes[caption.id] || caption.locked || caption.hidden) return []
    const by = { x: (x ?? photo.x) - photo.x, y: (y ?? photo.y) - photo.y }
    return Object.entries(moveObjects([caption], by))
  })
  return { ...changes, ...Object.fromEntries(carried) }
}

export function linkCaption(book: Book, spread: Spread, photoId: Id, textId: Id): Command[] {
  const holding = (id: Id) =>
    spreadPages(spread).find(({ objects }) => objects.some((object) => object.id === id))
  const [home, from] = [holding(photoId), holding(textId)]
  const caption = from?.objects.find(({ id }) => id === textId)
  if (!home || !from || !caption) return []
  const x = caption.x + pageLeft(book, from) - pageLeft(book, home)
  return [
    ...(home === from
      ? []
      : [
          { type: 'deleteObjects' as const, pageId: from.id, objectIds: [textId] },
          { type: 'addObjects' as const, pageId: home.id, objects: [{ ...caption, x }] },
        ]),
    { type: 'changeObjects', pageId: home.id, objects: { [photoId]: { captionId: textId } } },
  ]
}

export function foldBand(book: Book, spread: Spread, frame: PhotoFrame): Box | null {
  if (book.spec.cover === 'layflat' || !spread.left || !spread.right) return null
  const box = bounds(frame)
  if (box.x >= 0 || box.x + box.width <= 0) return null
  const left = Math.max(-bindingLoss, box.x)
  const right = Math.min(bindingLoss, box.x + box.width)
  return { x: left, y: box.y, width: right - left, height: box.height }
}

export function hasFaceAtFold(book: Book, spread: Spread, frame: PhotoFrame): boolean {
  const band = foldBand(book, spread, frame)
  const photo = frame.photoId ? book.photos[frame.photoId] : undefined
  if (!band || !photo?.analysis) return false
  const matrix = placeBox(frame)
  return photo.analysis.faces.some((face) => {
    const points = photoPart(photo, frame, frame.crop, face).map((point) => apply(matrix, point))
    return touches(band, around(points))
  })
}
