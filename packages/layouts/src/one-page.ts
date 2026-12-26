import {
  allPages,
  applyCommands,
  type Book,
  center,
  type Command,
  dropPhotos,
  facingPages,
  type Id,
  type Layout,
  newId,
  type Page,
  type PageObject,
  type Photo,
  plainCrop,
  spreadAt,
  spreadIndexOf,
  swapPhotos,
  type TextBox,
  trimBox,
} from '@photobook/core'
import { applyLayout, captionsOn, hasWords, movablePhotos, photosHeld } from './apply.ts'
import { inOrder } from './chapters.ts'
import { Filler, isWordless } from './fill.ts'
import { arrange, photoSlots, type Placement } from './layout.ts'
import { isFrame, isOtherHalf, isPartOf, isText, pagesFor } from './objects.ts'
import { blankLayout } from './page-layouts.ts'
import { poorPhotos, scorePhotos } from './quality.ts'
import { leaveTrays, trayOf, unusedNear, withTray } from './tray.ts'

type Way = { layout: Layout; photoIds: Id[] }

const photosOf = (book: Book, ids: Id[]): Photo[] => ids.flatMap((id) => book.photos[id] ?? [])

const looseTexts = (book: Book, page: Page): TextBox[] => {
  const captions = new Set(page.objects.filter(isFrame).map(({ captionId }) => captionId))
  return page.objects
    .filter(isText)
    .filter((text) => !captions.has(text.id) && hasWords(book, text))
}

function waysToHold(
  book: Book,
  page: Page,
  layouts: Layout[],
  count: number,
  photos: Photo[],
): Way[] {
  const fitting = layouts.filter(
    (layout) => layout.kind === 'page' && photoSlots(layout).length === count,
  )
  const plain = fitting.filter(isWordless)
  const wordy = fitting.filter((layout) => !isWordless(layout))
  const usable = looseTexts(book, page).length ? [wordy, plain] : [plain.length ? plain : wordy]
  if (photos.length < count) {
    return usable.flat().map((layout) => ({ layout, photoIds: photos.map(({ id }) => id) }))
  }
  const facing = facingPages(book, page.id)
  const side = facing?.[0].id === page.id ? { left: page.id } : { right: page.id }
  const [only] = photos
  return usable
    .flatMap((suited) => {
      const filler = new Filler(book, suited, () => 0)
      return [
        ...filler.rank(photos, side, null),
        ...(only && count === 1 ? filler.rank(photos, side, only) : []),
      ]
    })
    .flatMap(({ parts: [part] }) =>
      part?.layout ? [{ layout: part.layout, photoIds: part.photoIds }] : [],
    )
}

function arrangeIn(book: Book, page: Page, { layout, photoIds }: Way): Command[] {
  const captions = captionsOn(book, [page])
  const applied = applyLayout(book, page.id, layout, {
    photoIds,
    bySlot: true,
    keepText: true,
    ...(captions && { captions }),
  })
  const beside = (facingPages(book, page.id) ?? []).filter(
    ({ id, locked }) => id !== page.id && !locked,
  )
  return withTray(book, [page.id, ...beside.map(({ id }) => id)], applied)
}

const framesOn = (page: Page) => page.objects.filter(isFrame)
const isEmpty = ({ photoId }: { photoId: Id | null }) => !photoId
const spacesOn = (page: Page) =>
  framesOn(page).filter((frame) => isEmpty(frame) && !frame.locked && !frame.hidden)

export const photoCount = (book: Book, page: Page): number =>
  photosHeld(book, page.id, 'page').length + framesOn(page).filter(isEmpty).length

function waiting(book: Book, page: Page): Id[] {
  const at = book.pages.findIndex(({ id }) => id === page.id)
  const near = book.pages
    .map(({ id }, index) => ({ away: Math.abs(index - at), held: photosHeld(book, id, 'page') }))
    .filter(({ held }) => held.length)
    .toSorted((a, b) => a.away - b.away)[0]
  const pageIds = (facingPages(book, page.id) ?? [page])
    .filter(({ id, locked }) => id === page.id || !locked)
    .map(({ id }) => id)
  const beside = trayOf(book, pageIds)
  const unused = unusedNear(book, near?.held ?? [])
  const { blurry, spare } = poorPhotos(photosOf(book, [...(near?.held ?? []), ...unused]))
  const isPoor = (id: Id) => Number(blurry.has(id) || spare.has(id))
  return [
    ...beside.filter((id) => unused.includes(id)),
    ...unused.filter((id) => !beside.includes(id)).toSorted((a, b) => isPoor(a) - isPoor(b)),
  ]
}

export function changePhotoCount(
  book: Book,
  pageId: Id,
  count: number,
  layouts: Layout[],
): Command[] {
  const [page] = pagesFor(book, pageId, 'page')
  if (!page || page.locked || page.kind === 'cover') return []
  const own = photosOf(book, movablePhotos(book, [page]))
  const room = count - (photoCount(book, page) - own.length - spacesOn(page).length)
  if (room < 0) return []
  if (room === 0) return arrangeIn(book, page, { layout: blankLayout, photoIds: [] })
  const scores = scorePhotos(own)
  const scoreAt = (index: number) => scores.get(own[index]?.id ?? '') ?? 0
  const best = new Set([...own.keys()].toSorted((a, b) => scoreAt(b) - scoreAt(a)).slice(0, room))
  const more = own.length < room ? photosOf(book, waiting(book, page)) : []
  const added = more.slice(0, room - own.length)
  const photos = [...own.filter((_, index) => best.has(index)), ...added]
  const [way] = waysToHold(book, page, layouts, room, photos)
  return way
    ? inTurn(book, [
        () =>
          leaveTrays(
            book,
            added.map(({ id }) => id),
          ),
        (now) => arrangeIn(now, page, way),
      ])
    : []
}

function needsWordsLayout(book: Book, page: Page, ways: Way[]): boolean {
  const texts = looseTexts(book, page).filter(({ locked, hidden }) => !locked && !hidden)
  const made = ways.map(({ layout }) => layout).filter((layout) => !isWordless(layout))
  const isPlaced = ({ slot, whole }: Placement) =>
    slot.kind === 'text' && texts.some(({ x, y }) => Math.hypot(x - whole.x, y - whole.y) < 0.01)
  return (
    texts.length > 0 &&
    made.length > 0 &&
    !made.some(({ id }) => id === page.layoutId) &&
    !made.some((layout) => arrange(book, page.id, layout).some(isPlaced))
  )
}

export function tryAnother(book: Book, pageId: Id, layouts: Layout[]): Command[] {
  const [page] = pagesFor(book, pageId, 'page')
  if (!page || page.locked || page.kind === 'cover') return []
  const own = inOrder(photosOf(book, movablePhotos(book, [page])), 'date')
  const spaces = spacesOn(page).length
  const ways = waysToHold(book, page, layouts, own.length + spaces, own)
  const now = needsWordsLayout(book, page, ways)
    ? -1
    : ways.findIndex(({ layout }) => layout.id === page.layoutId)
  const way = ways[(now + 1) % Math.max(1, ways.length)]
  return way && way.layout.id !== page.layoutId ? arrangeIn(book, page, way) : []
}

type Step = (book: Book) => Command[]

function inTurn(book: Book, steps: Step[]): Command[] {
  let now = book
  return steps.flatMap((step) => {
    const commands = step(now)
    now = applyCommands(now, commands)
    return commands
  })
}

const spreadOf = (book: Book, pageId: Id) => spreadAt(book, spreadIndexOf(book, pageId))!

function rearrange(book: Book, pageId: Id, layouts: Layout[], more: Id[] = []): Command[] {
  const [page] = pagesFor(book, pageId, 'page')
  if (!page || page.kind === 'cover') return []
  const photos = photosOf(book, [...movablePhotos(book, [page]), ...more])
  const wanted = photos.length + spacesOn(page).length
  if (!wanted) return []
  const counts = layouts
    .filter(({ kind }) => kind === 'page')
    .map((layout) => photoSlots(layout).length)
    .filter((count) => count >= wanted)
  const [way] = waysToHold(book, page, layouts, Math.min(...counts), photos)
  const middle = center(trimBox(book, page))
  return way
    ? arrangeIn(book, page, way)
    : dropPhotos(book, spreadOf(book, pageId), more, middle, null).commands
}

const freeSpaces = (book: Book, page: Page) =>
  spacesOn(page).filter((frame) => !isPartOf(facingPages(book, page.id) ?? [page], frame))

export function placeOnPage(book: Book, pageId: Id, dropped: Id[], layouts: Layout[]): Command[] {
  const [page] = pagesFor(book, pageId, 'page')
  if (!page || page.locked) return []
  const photoIds = dropped.filter((id) => Object.hasOwn(book.photos, id))
  const spaces = freeSpaces(book, page)
  const more = photoIds.slice(spaces.length)
  const middle = center(trimBox(book, page))
  return inTurn(book, [
    () => leaveTrays(book, photoIds),
    ...spaces.map(
      ({ id }, index): Step =>
        (now) =>
          dropPhotos(now, spreadOf(now, pageId), photoIds.slice(index, index + 1), middle, id)
            .commands,
    ),
    (now) => (more.length ? rearrange(now, pageId, layouts, more) : []),
  ])
}

export function movePhoto(book: Book, frameId: Id, pageId: Id, layouts: Layout[]): Command[] {
  const from = allPages(book).find(({ objects }) => objects.some(({ id }) => id === frameId))
  if (!from) return []
  const frame = framesOn(from).find(({ id }) => id === frameId)
  const [to] = pagesFor(book, pageId, 'page')
  if (!frame?.photoId || frame.locked || !to || to.locked || to === from) return []
  const { photoId } = frame
  const facing = facingPages(book, from.id) ?? [from]
  const isAcross = isPartOf(facing, frame)
  const isPiece = (object: PageObject) =>
    object === frame || (isAcross && isOtherHalf(object, frame))
  const left = facing.filter(({ objects }) => objects.some(isPiece))
  if (left.some(({ locked, objects }) => locked || objects.some((o) => isPiece(o) && o.locked))) {
    return []
  }
  const moved = { ...frame, id: newId(), groupId: null, captionId: null }
  const [space] = freeSpaces(book, to)
  const arrive: Step[] = isAcross
    ? [(now) => placeOnPage(now, pageId, [photoId], layouts)]
    : [
        () => [{ type: 'addObjects', pageId, objects: [moved] }],
        (now) =>
          space
            ? [
                ...swapPhotos(now, spreadOf(now, pageId), moved.id, space.id),
                { type: 'deleteObjects', pageId, objectIds: [moved.id] },
              ]
            : rearrange(now, pageId, layouts),
      ]
  return inTurn(book, [
    () =>
      left.map(({ id, kind, objects }): Command => {
        if (kind === 'cover') {
          const emptied = { photoId: null, crop: plainCrop }
          return { type: 'changeObjects', pageId: id, objects: { [frameId]: emptied } }
        }
        const pieces = objects.filter(isPiece)
        const captions = objects.filter(
          (object) =>
            isText(object) &&
            !hasWords(book, object) &&
            pieces.some((piece) => isFrame(piece) && piece.captionId === object.id),
        )
        return {
          type: 'deleteObjects',
          pageId: id,
          objectIds: [...pieces, ...captions].map((object) => object.id),
        }
      }),
    ...left.map(
      ({ id }): Step =>
        (now) =>
          rearrange(now, id, layouts),
    ),
    ...arrive,
  ])
}
