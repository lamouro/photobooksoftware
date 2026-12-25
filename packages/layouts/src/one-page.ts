import {
  allPages,
  type Book,
  type Command,
  facingPages,
  type Id,
  type Layout,
  type Page,
  type Photo,
} from '@photobook/core'
import { applyLayout, captionsOn, hasWords, movablePhotos, photosHeld } from './apply.ts'
import { inOrder } from './chapters.ts'
import { Filler, isWordless } from './fill.ts'
import { photoSlots } from './layout.ts'
import { isFrame, isText, pagesFor } from './objects.ts'
import { poorPhotos, scorePhotos } from './quality.ts'
import { trayOf, unusedNear, withTray } from './tray.ts'

type Way = { layout: Layout; photoIds: Id[] }

const photosOf = (book: Book, ids: Id[]): Photo[] => ids.flatMap((id) => book.photos[id] ?? [])

const isLoose = (book: Book, page: Page) => {
  const captions = new Set(page.objects.filter(isFrame).map(({ captionId }) => captionId))
  return page.objects.some(
    (object) => isText(object) && !captions.has(object.id) && hasWords(book, object),
  )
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
  const wordy = isLoose(book, page) ? fitting.filter((layout) => !isWordless(layout)) : []
  const suited = wordy.length ? wordy : fitting.filter(isWordless)
  const usable = suited.length ? suited : fitting
  if (photos.length < count) {
    return usable.map((layout) => ({ layout, photoIds: photos.map(({ id }) => id) }))
  }
  const filler = new Filler(book, usable, () => 0)
  const facing = facingPages(book, page.id)
  const side = facing?.[0].id === page.id ? { left: page.id } : { right: page.id }
  const [only] = photos
  return [
    ...filler.rank(photos, side, null),
    ...(only && count === 1 ? filler.rank(photos, side, only) : []),
  ].flatMap(({ parts: [part] }) =>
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
  const elsewhere = new Set(allPages(book).flatMap(({ tray }) => tray ?? []))
  const unused = unusedNear(book, near?.held ?? [])
  const { blurry, spare } = poorPhotos(photosOf(book, [...(near?.held ?? []), ...unused]))
  const isPoor = (id: Id) => Number(blurry.has(id) || spare.has(id))
  return [
    ...beside.filter((id) => unused.includes(id)),
    ...unused.filter((id) => !elsewhere.has(id)).toSorted((a, b) => isPoor(a) - isPoor(b)),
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
  const room = count - (photosHeld(book, pageId, 'page').length - own.length)
  if (room < 1) return []
  const scores = scorePhotos(own)
  const best = new Set(
    own.toSorted((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0)).slice(0, room),
  )
  const more = own.length < room ? photosOf(book, waiting(book, page)) : []
  const photos = [...own.filter((photo) => best.has(photo)), ...more.slice(0, room - own.length)]
  const [way] = waysToHold(book, page, layouts, room, photos)
  return way ? arrangeIn(book, page, way) : []
}

export function tryAnother(book: Book, pageId: Id, layouts: Layout[]): Command[] {
  const [page] = pagesFor(book, pageId, 'page')
  if (!page || page.locked || page.kind === 'cover') return []
  const own = inOrder(photosOf(book, movablePhotos(book, [page])), 'date')
  const spaces = framesOn(page).filter((frame) => isEmpty(frame) && !frame.locked).length
  const ways = waysToHold(book, page, layouts, own.length + spaces, own)
  const now = ways.findIndex(({ layout }) => layout.id === page.layoutId)
  const way = ways[(now + 1) % Math.max(1, ways.length)]
  return way && way.layout.id !== page.layoutId ? arrangeIn(book, page, way) : []
}
