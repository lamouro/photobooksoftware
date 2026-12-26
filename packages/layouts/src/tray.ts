import {
  allPages,
  applyCommands,
  type Book,
  type Command,
  facingPages,
  frameCrop,
  type Id,
  type Layout,
  lookFor,
  type Photo,
} from '@photobook/core'
import { applyLayout, type Applied, type ApplyOptions, photosHeld } from './apply.ts'
import { findLayout } from './layout.ts'
import { isFrame, isPartOf, pagesFor } from './objects.ts'
import { pageLayouts } from './page-layouts.ts'
import { similarPhotos, timeOf } from './quality.ts'

export function trayOf(book: Book, pageIds: Id[]): Id[] {
  const pages = allPages(book).filter(({ id }) => pageIds.includes(id))
  const shown = new Set(pages.flatMap(({ id }) => photosHeld(book, id, 'page')))
  return [...new Set(pages.flatMap(({ tray }) => tray ?? []))].filter(
    (id) => !shown.has(id) && Object.hasOwn(book.photos, id),
  )
}

const putTray = (book: Book, pageId: Id, tray: Id[]): Command[] => {
  const now = allPages(book).find(({ id }) => id === pageId)?.tray ?? []
  return now.join() === tray.join() ? [] : [{ type: 'changePage', pageId, values: { tray } }]
}

export function withTray(book: Book, pageIds: Id[], { commands, extra }: Applied): Command[] {
  const [first, ...rest] = pageIds
  if (!first || !commands.length) return commands
  const next = applyCommands(book, commands)
  const waiting = [...new Set([...trayOf(book, pageIds), ...extra])]
  const placed = new Set(pageIds.flatMap((id) => photosHeld(next, id, 'page')))
  return [
    ...commands,
    ...putTray(
      next,
      first,
      waiting.filter((id) => !placed.has(id)),
    ),
    ...rest.flatMap((id) => putTray(next, id, [])),
  ]
}

export const leaveTrays = (book: Book, photoIds: Id[]): Command[] =>
  allPages(book).flatMap(({ id, tray = [] }) =>
    putTray(
      book,
      id,
      tray.filter((photoId) => !photoIds.includes(photoId)),
    ),
  )

export function takeFromTray(book: Book, pageIds: Id[], photoId: Id): Command[] {
  return pageIds.flatMap((id) =>
    putTray(
      book,
      id,
      trayOf(book, [id]).filter((other) => other !== photoId),
    ),
  )
}

export function layOut(
  book: Book,
  pageId: Id,
  layout: Layout,
  options: ApplyOptions = {},
): Command[] {
  const pageIds = pagesFor(book, pageId, layout.kind).map(({ id }) => id)
  const more = trayOf(book, pageIds)
  return withTray(book, pageIds, applyLayout(book, pageId, layout, { ...options, more }))
}

export function contentsPage(book: Book, pageId: Id, heading: string): Command[] {
  const layout = findLayout(pageLayouts, 'contents')
  return layout ? layOut(book, pageId, layout, { heading }) : []
}

const everyInside = (book: Book) => allPages(book).filter(({ kind }) => kind !== 'cover')

export function unusedNear(book: Book, near: Id[]): Id[] {
  const used = new Set(everyInside(book).flatMap(({ id }) => photosHeld(book, id, 'page')))
  const times = near.flatMap((id) => {
    const photo = book.photos[id]
    return (photo && timeOf(photo)) ?? []
  })
  const distance = (photo: Photo) => {
    const time = timeOf(photo)
    return typeof time === 'number'
      ? Math.min(Infinity, ...times.map((other) => Math.abs(other - time)))
      : Infinity
  }
  return Object.values(book.photos)
    .filter(({ id, hidden }) => !hidden && !used.has(id))
    .map((photo) => ({ id: photo.id, away: distance(photo) }))
    .toSorted((a, b) => (a.away === b.away ? 0 : a.away - b.away))
    .map(({ id }) => id)
}

export function fillEmpty(book: Book, pageId: Id): Command[] {
  const page = pagesFor(book, pageId, 'page')[0]
  if (!page) return []
  const facing = facingPages(book, pageId) ?? [page]
  const near = facing.flatMap(({ id }) => photosHeld(book, id, 'page'))
  const unused = unusedNear(book, near)
  const wanted = [
    ...new Set([
      ...trayOf(
        book,
        facing.map(({ id }) => id),
      ),
      ...near.flatMap((id) => similarPhotos(book, id)),
      ...unused,
    ]),
  ].filter((id) => unused.includes(id))
  const objects = page.objects
    .filter(isFrame)
    .filter((frame) => !frame.photoId && !frame.locked && !isPartOf(facing, frame))
    .flatMap((frame, index) => {
      const photo = book.photos[wanted[index] ?? '']
      if (!photo) return []
      const crop = frameCrop(book, page, frame, photo)
      return [[frame.id, { photoId: photo.id, crop, look: lookFor(photo, frame.look) }] as const]
    })
  return objects.length
    ? [
        ...leaveTrays(
          book,
          objects.map(([, { photoId }]) => photoId),
        ),
        { type: 'changeObjects', pageId, objects: Object.fromEntries(objects) },
      ]
    : []
}
