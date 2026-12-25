import type { Book, Box, Crop, Id, Page, Photo, PhotoAnalysis, PhotoFrame } from './book.ts'
import { allPages, onInsides } from './change.ts'
import { sheetOf } from './cover.ts'
import { partCrop, wholeCrop } from './crop.ts'
import { bleedBox } from './sheet.ts'
import { foldIn, smartCrop } from './smart-crop.ts'
import { facingPages, pageLeft, printedBox } from './spread.ts'

export type Analyses = Record<Id, PhotoAnalysis | null>

function acrossFold(book: Book, page: Page, frame: PhotoFrame, photo: Photo) {
  const own: Box = { ...frame, x: frame.x + pageLeft(book, page) }
  const other = facingPages(book, page.id)?.find(({ id }) => id !== page.id)
  const half =
    frame.groupId !== null &&
    frame.photoId === photo.id &&
    other?.objects.find(
      (object) =>
        object.kind === 'photo' &&
        object.groupId === frame.groupId &&
        object.photoId === frame.photoId,
    )
  if (!other || !half) return { own, whole: null, isHalfLocked: false }
  const x = half.x + pageLeft(book, other)
  const left = Math.min(own.x, x)
  const width = Math.max(own.x + own.width, x + half.width) - left
  const isHalfLocked = other.locked || half.locked
  return { own, whole: { x: left, y: own.y, width, height: own.height }, isHalfLocked }
}

export function frameCrop(book: Book, page: Page, frame: PhotoFrame, photo: Photo): Crop {
  if (!facingPages(book, page.id)) return smartCrop(photo, frame)
  const { own, whole } = acrossFold(book, page, frame, photo)
  return whole
    ? partCrop(photo, whole, own, smartCrop(photo, whole, foldIn(book, whole)))
    : smartCrop(photo, frame, foldIn(book, own))
}

export function handCrop(book: Book, page: Page, frame: PhotoFrame, photo: Photo): Crop | null {
  if (isSame(frame.crop, frameCrop(book, page, frame, photo))) return null
  const { own, whole } = acrossFold(book, page, frame, photo)
  return whole ? wholeCrop(photo, whole, own, frame.crop) : frame.crop
}

export function backgroundCrop(book: Book, page: Page, photo: Photo, isAcross = false): Crop {
  const own = bleedBox(sheetOf(book, page))
  const facing = isAcross ? facingPages(book, page.id) : null
  if (!facing) return smartCrop(photo, own)
  const whole = printedBox(book, { left: facing[0], right: facing[1] })
  const crop = smartCrop(photo, whole, foldIn(book, whole))
  return partCrop(photo, whole, { ...own, x: own.x + pageLeft(book, page) }, crop)
}

const isSame = (a: Crop, b: Crop): boolean =>
  (Object.keys(a) as (keyof Crop)[]).every((key) => {
    const [one, two] = [a[key], b[key]]
    return typeof one === 'number' && typeof two === 'number'
      ? Math.abs(one - two) < 1e-6
      : one === two
  })

export function recrop(book: Book, before: Analyses): Book {
  const renew = (id: Id, crop: Crop, ways: ((photo: Photo) => Crop)[]): Crop => {
    const photo = book.photos[id]
    const analysis = before[id]
    if (!photo?.analysis || analysis === undefined) return crop
    const way = ways.find((make) => isSame(make({ ...photo, analysis }), crop))
    const next = way?.(photo)
    return next && !isSame(next, crop) ? next : crop
  }
  const change = (page: Page): Page => {
    if (page.locked) return page
    const { background } = page
    const isOtherLocked = facingPages(book, page.id)?.some(({ locked }) => locked)
    const objects = page.objects.map((object) => {
      if (object.kind !== 'photo' || object.locked || object.photoId === null) return object
      const shown = book.photos[object.photoId]
      if (shown && acrossFold(book, page, object, shown).isHalfLocked) return object
      const crop = renew(object.photoId, object.crop, [
        (photo) => frameCrop(book, page, object, photo),
      ])
      return crop === object.crop ? object : { ...object, crop }
    })
    const behind =
      background?.kind === 'photo' &&
      renew(background.photoId, background.crop, [
        (photo) => backgroundCrop(book, page, photo),
        ...(isOtherLocked ? [] : [(photo: Photo) => backgroundCrop(book, page, photo, true)]),
      ])
    const isRenewed = behind && background.crop !== behind
    if (!isRenewed && objects.every((object, index) => object === page.objects[index])) return page
    return {
      ...page,
      objects,
      background: isRenewed ? { ...background, crop: behind } : background,
    }
  }
  const next = {
    ...book,
    cover: change(book.cover),
    pages: book.pages.map(change),
    ...onInsides(book, change),
  }
  const old = allPages(book)
  return allPages(next).every((page, index) => page === old[index]) ? book : next
}
