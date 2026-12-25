import { allPages, type Book, type Id, photosOn } from '@photobook/core'
import { isText, isTyped, wordsIn } from './objects.ts'

export type Lost = { photoIds: Id[]; words: string[] }

const photosIn = (book: Book): Set<Id> =>
  new Set([...photosOn(book), ...allPages(book).flatMap(({ tray }) => tray ?? [])])

function wordsBy(book: Book): Map<Id, string> {
  const stories = allPages(book).flatMap(({ objects }) =>
    objects.filter(isText).flatMap(({ storyId }) => book.stories[storyId] ?? []),
  )
  return new Map([
    ...stories.filter(isTyped).map((story) => [story.id, wordsIn(story)] as const),
    ...book.notes.map(({ id, text }) => [id, text] as const),
  ])
}

export function lostBetween(before: Book, after: Book): Lost {
  const [photos, words] = [photosIn(after), wordsBy(after)]
  return {
    photoIds: [...photosIn(before)].filter((id) => !photos.has(id)),
    words: [...wordsBy(before)].flatMap(([id, text]) => (words.get(id) === text ? [] : [text])),
  }
}
