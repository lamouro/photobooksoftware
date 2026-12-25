import { allPages, type Book, type Id, type Photo, type PhotoSource } from '@photobook/core'
import { scorePhotos } from '@photobook/layouts'

export type Sort = { by: 'taken' | 'name' | 'added' | 'rating'; descending: boolean }
export type Filters = {
  search: string
  albumId: Id | null
  use: 'any' | 'used' | 'unused'
  shape: 'any' | 'portrait' | 'landscape'
  source: 'any' | PhotoSource
  rating: number
  from: string
  to: string
  best: boolean
  favorites: boolean
  small: boolean
  blurry: boolean
  lookalikes: boolean
  hidden: boolean
  suggested: ReadonlySet<Id> | null
}

export const everything: Filters = {
  search: '',
  albumId: null,
  use: 'any',
  shape: 'any',
  source: 'any',
  rating: 0,
  from: '',
  to: '',
  best: false,
  favorites: false,
  small: false,
  blurry: false,
  lookalikes: false,
  hidden: false,
  suggested: null,
}

const blurryBelow = 0.3
const bestShare = 1 / 3
const shortestPrintSide = 200
const byName = new Intl.Collator('en', { numeric: true }).compare

export const isTooSmall = ({ width, height }: Photo): boolean =>
  Math.min(width, height) < shortestPrintSide

export function usesOf(book: Book): Map<Id, Id[]> {
  const uses = new Map<Id, Id[]>()
  for (const page of allPages(book)) {
    const placed = [
      ...(page.background?.kind === 'photo' ? [page.background.photoId] : []),
      ...page.objects.flatMap((object) =>
        object.kind === 'photo' && object.photoId ? [object.photoId] : [],
      ),
    ]
    for (const id of placed) uses.set(id, [...(uses.get(id) ?? []), page.id])
  }
  return uses
}

function dayOf(takenAt: string): string {
  if (!takenAt.endsWith('Z')) return takenAt.slice(0, 10)
  const date = new Date(takenAt)
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  return parts.map((part) => String(part).padStart(2, '0')).join('-')
}

const sortValue = ({ takenAt, addedAt, rating }: Photo, by: Sort['by']): number | null => {
  if (by === 'rating') return rating
  const date = by === 'taken' ? takenAt : addedAt
  return date ? Date.parse(date) : null
}

function bestOf(photos: Photo[]): Photo[] {
  const scores = scorePhotos(photos)
  const scoreOf = ({ id }: Photo) => scores.get(id) ?? 0
  return photos
    .toSorted((a, b) => scoreOf(b) - scoreOf(a))
    .slice(0, Math.ceil(photos.length * bestShare))
}

export function selectPhotos(
  book: Book,
  uses: ReadonlyMap<Id, Id[]>,
  filters: Filters,
  { by, descending }: Sort,
): Photo[] {
  const { use, shape, source, from, to } = filters
  const photos = Object.values(book.photos)
  const album = book.albums.find(({ id }) => id === filters.albumId)
  const inAlbum = album && new Set(album.photoIds)
  const albumNames = new Map<Id, string>()
  for (const { name, photoIds } of book.albums) {
    for (const id of photoIds) albumNames.set(id, `${albumNames.get(id) ?? ''} ${name}`)
  }
  const alike = Map.groupBy(photos, ({ analysis }) => analysis?.lookalike ?? '')
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)

  const fits = (photo: Photo): boolean => {
    const { id, width, height, takenAt, analysis } = photo
    const day = takenAt ? dayOf(takenAt) : null
    const known = [photo.name, albumNames.get(id), ...(photo.tags ?? [])].join(' ').toLowerCase()
    return (
      (filters.hidden || !photo.hidden) &&
      (!inAlbum || inAlbum.has(id)) &&
      (!filters.suggested || filters.suggested.has(id)) &&
      (use === 'any' || uses.has(id) === (use === 'used')) &&
      (shape === 'any' || (shape === 'portrait' ? height > width : width > height)) &&
      (source === 'any' || photo.sourceKind === source) &&
      photo.rating >= filters.rating &&
      (!from || (day !== null && day >= from)) &&
      (!to || (day !== null && day <= to)) &&
      (!filters.favorites || photo.favorite) &&
      (!filters.small || isTooSmall(photo)) &&
      (!filters.blurry || (analysis !== null && analysis.sharpness < blurryBelow)) &&
      (!filters.lookalikes ||
        (Boolean(analysis?.lookalike) && (alike.get(analysis!.lookalike)?.length ?? 0) > 1)) &&
      words.every((word) => known.includes(word))
    )
  }

  const direction = descending ? -1 : 1
  const found = photos.filter(fits)
  return (filters.best ? bestOf(found) : found)
    .map((photo) => ({ photo, value: sortValue(photo, by) }))
    .toSorted((a, b) => {
      if (by === 'name') return direction * byName(a.photo.name, b.photo.name)
      if (a.value === b.value) return byName(a.photo.name, b.photo.name)
      if (a.value === null || b.value === null) return a.value === null ? 1 : -1
      return direction * (a.value - b.value)
    })
    .map(({ photo }) => photo)
}

export const filterCount = (filters: Filters): number =>
  (Object.keys(everything) as (keyof Filters)[]).filter(
    (key) => key !== 'search' && key !== 'albumId' && filters[key] !== everything[key],
  ).length
