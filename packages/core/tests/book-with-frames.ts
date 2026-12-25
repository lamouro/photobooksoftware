import {
  applyCommands,
  type Book,
  createBook,
  type PageObject,
  type Spread,
  spreadsOf,
} from '../src/index.ts'
import { pageId, photoRecord, spec } from './sample-book.ts'

export const photos = [
  photoRecord('a'.repeat(64)),
  photoRecord('b'.repeat(64), { width: 1500, height: 2000 }),
]

export function bookWith(left: PageObject[], right: PageObject[] = []): Book {
  const book = createBook(spec)
  return applyCommands(book, [
    { type: 'putPhotos', photos },
    { type: 'addObjects', pageId: pageId(book, 1), objects: left },
    { type: 'addObjects', pageId: pageId(book, 2), objects: right },
  ])
}

export const middle = (book: Book): Spread => spreadsOf(book)[1]!
