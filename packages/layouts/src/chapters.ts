import type { Album, Id, Photo } from '@photobook/core'
import { timeOf } from './quality.ts'

export type PhotoOrder = 'date' | 'name' | 'library'
export type PhotoChapter = { name: string | null; photos: Photo[] }

const minute = 60_000
const hour = 60 * minute
const day = 24 * hour
const longestBreak = 3 * day
const fewestPhotos = 6

const names = new Intl.Collator('en', { numeric: true })
const isSure = ({ dateFrom }: Photo) => dateFrom !== null && dateFrom !== 'file'

function byDate(photos: Photo[]): Photo[] {
  const named = photos.toSorted((a, b) => names.compare(a.name, b.name))
  const isAnySure = photos.some((photo) => isSure(photo) && timeOf(photo) !== null)
  const times = new Map<Id, number>()
  let nearest: number | null = null
  const settle = (photo: Photo) => {
    const own = isSure(photo) || !isAnySure ? timeOf(photo) : null
    nearest = own ?? nearest
    if (nearest !== null) times.set(photo.id, nearest)
  }
  named.forEach(settle)
  for (const photo of named.toReversed()) {
    const time = times.get(photo.id)
    if (time === undefined) settle(photo)
    else nearest = time
  }
  return named.toSorted((a, b) => (times.get(a.id) ?? 0) - (times.get(b.id) ?? 0))
}

export function inOrder(photos: Photo[], order: PhotoOrder): Photo[] {
  if (order === 'date') return byDate(photos)
  return order === 'name' ? photos.toSorted((a, b) => names.compare(a.name, b.name)) : photos
}

const sureTime = (photo: Photo) => (isSure(photo) ? timeOf(photo) : null)

function gapsOf(photos: Photo[]): (number | null)[] {
  let last: number | null = null
  return photos.map((photo) => {
    const time = sureTime(photo)
    const gap = time === null || last === null ? null : time - last
    last = time ?? last
    return gap
  })
}

const dayOf = (photo: Photo) => Math.floor((sureTime(photo) ?? 0) / day)

export function momentStarts(photos: Photo[]): Set<number> {
  const gaps = gapsOf(photos)
  const usual = new Map<number, number>()
  const byDay = Map.groupBy(photos.keys(), (index) => dayOf(photos[index] as Photo))
  for (const [key, indexes] of byDay) {
    const sorted = [...indexes].flatMap((index) => {
      const gap = gaps[index]
      return typeof gap === 'number' && gap < day ? [gap] : []
    })
    sorted.sort((a, b) => a - b)
    const middle = sorted[Math.floor(sorted.length / 2)] ?? 0
    usual.set(key, Math.min(6 * hour, Math.max(20 * minute, 3 * middle)))
  }
  return new Set(
    photos.flatMap((photo, index) => {
      const gap = gaps[index]
      const isNew = typeof gap === 'number' && gap > (usual.get(dayOf(photo)) ?? 0)
      return isNew || index === 0 ? [index] : []
    }),
  )
}

const formats = {
  full: new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }),
  short: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }),
}

export function dateRange(photos: Photo[]): string | null {
  const times = photos.map(sureTime).filter((time) => time !== null)
  if (!times.length) return null
  const [from, to] = [new Date(Math.min(...times)), new Date(Math.max(...times))]
  const [first, last] = [formats.full.format(from), formats.full.format(to)]
  if (first === last) return last
  if (from.getUTCFullYear() !== to.getUTCFullYear()) return `${first} – ${last}`
  if (from.getUTCMonth() !== to.getUTCMonth()) return `${formats.short.format(from)} – ${last}`
  return `${from.getUTCDate()}–${last}`
}

function dated(photos: Photo[]): PhotoChapter[] {
  const gaps = gapsOf(photos)
  const chapters: PhotoChapter[] = []
  for (const [index, photo] of photos.entries()) {
    if (!index || (gaps[index] ?? 0) >= longestBreak) chapters.push({ name: null, photos: [] })
    chapters.at(-1)?.photos.push(photo)
  }
  return chapters
}

const between = (a: PhotoChapter | undefined, b: PhotoChapter | undefined): number => {
  if (!a || !b) return Infinity
  const end = a.photos.map(sureTime).findLast((time) => time !== null)
  const start = b.photos.map(sureTime).find((time) => time !== null)
  return typeof end === 'number' && typeof start === 'number'
    ? Math.abs(start - end)
    : Number.MAX_VALUE
}

function joinAt(chapters: PhotoChapter[], index: number): PhotoChapter[] {
  const isBefore =
    between(chapters[index - 1], chapters[index]) <= between(chapters[index], chapters[index + 1])
  const first = isBefore ? index - 1 : index
  const [a, b] = [chapters[first], chapters[first + 1]]
  if (!a || !b) return chapters
  const name = a.photos.length >= b.photos.length ? a.name : b.name
  return chapters.toSpliced(first, 2, { name, photos: [...a.photos, ...b.photos] })
}

function smallest(chapters: PhotoChapter[]): number {
  const sizes = chapters.map(({ photos }) => photos.length)
  return sizes.indexOf(Math.min(...sizes))
}

export function atMost(chapters: PhotoChapter[], most: number): PhotoChapter[] {
  let joined = chapters
  while (joined.length > Math.max(1, most)) joined = joinAt(joined, smallest(joined))
  return joined
}

export function splitChapters(
  photos: Photo[],
  by: 'date' | 'album' | 'none',
  albums: Album[],
  most: number,
): PhotoChapter[] {
  if (!photos.length) return []
  if (by === 'none') return [{ name: null, photos }]
  if (by === 'album') {
    const albumOf = (photo: Photo) => albums.find(({ photoIds }) => photoIds.includes(photo.id))
    const groups = Map.groupBy(photos, albumOf)
    const chapters = albums.flatMap((album): PhotoChapter[] => {
      const members = groups.get(album)
      return members ? [{ name: album.name, photos: members }] : []
    })
    const rest = groups.get(undefined)
    return atMost(rest ? [...chapters, { name: 'More photos', photos: rest }] : chapters, most)
  }
  let chapters = dated(photos)
  while (chapters.length > 1 && (chapters[smallest(chapters)]?.photos.length ?? 0) < fewestPhotos) {
    chapters = joinAt(chapters, smallest(chapters))
  }
  return atMost(chapters, most).map((chapter) => ({ ...chapter, name: dateRange(chapter.photos) }))
}
