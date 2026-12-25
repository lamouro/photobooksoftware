import { type Book, type Id, type Page, type Photo, shorten } from '@photobook/core'
import { type ChapterFacts, mostChapterPhotos, mostKeyPhotos } from './task.ts'

export type ChapterScope = ChapterFacts & { photoIds: Id[] }

export function photosOnPages(pages: Page[]): Id[] {
  const ids = pages.flatMap(({ background, objects }) => [
    ...(background?.kind === 'photo' ? [background.photoId] : []),
    ...objects.flatMap((object) =>
      object.kind === 'photo' && object.photoId ? [object.photoId] : [],
    ),
  ])
  return [...new Set(ids)]
}

function spread<T>(items: T[], most: number): T[] {
  if (items.length <= most || most < 2) return items.slice(0, most)
  return Array.from({ length: most }, (_, index) => {
    const at = Math.round((index * (items.length - 1)) / (most - 1))
    return items[at]!
  })
}

export function chapterScopes({ chapters, pages, photos }: Book): ChapterScope[] {
  const starts = chapters
    .map((chapter) => ({
      ...chapter,
      start: pages.findIndex(({ id }) => id === chapter.startPageId),
    }))
    .toSorted((a, b) => a.start - b.start)
  return starts.map(({ id, name, start }, index) => {
    const photoIds = photosOnPages(pages.slice(start, starts[index + 1]?.start))
    const dates = photoIds
      .flatMap((photoId) => photos[photoId]?.takenAt?.slice(0, 10) ?? [])
      .toSorted()
    return { id, name, from: dates[0] ?? null, to: dates.at(-1) ?? null, photoIds }
  })
}

export const forNaming = (chapters: ChapterScope[]): ChapterScope[] =>
  chapters.map((chapter) => ({
    ...chapter,
    photoIds: spread(chapter.photoIds, mostChapterPhotos),
  }))

export const factsOnly = (chapters: ChapterScope[]): ChapterFacts[] =>
  chapters.map(({ photoIds: _photoIds, ...facts }) => facts)

const worth = ({ favorite, rating }: Photo): number => rating + (favorite ? 5 : 0)

export function keyPhotos(book: Book): Id[] {
  const placed = photosOnPages([book.cover, ...book.pages]).flatMap((id) => book.photos[id] ?? [])
  const liked = placed.filter((photo) => worth(photo) > 0).toSorted((a, b) => worth(b) - worth(a))
  const rest = placed.filter((photo) => worth(photo) === 0)
  const best = liked.slice(0, mostKeyPhotos)
  return [...best, ...spread(rest, mostKeyPhotos - best.length)].map(({ id }) => id)
}

export const writtenCaptions = ({ photos }: Book): string[] =>
  Object.values(photos).flatMap(({ caption }) => shorten(caption.trim(), 1000) || [])
