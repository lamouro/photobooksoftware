import { applyCommands, type Book, type Id } from '@photobook/core'
import { draftBook, usualChoices } from '@photobook/layouts'
import { sampleBook, samplePhoto, shapes } from '../../../packages/layouts/tests/samples.ts'

const minutes = 60_000

export function sorted(count: number, perPage: number[], chapterLength: number): Book {
  let time = Date.UTC(2024, 5, 1, 9)
  const photos = Array.from({ length: count }, (_, index) => {
    time += (index && index % chapterLength === 0 ? 5 * 24 * 60 : 2) * minutes
    return samplePhoto(index, {
      takenAt: new Date(time).toISOString().slice(0, 19),
      dateFrom: 'photo',
    })
  })
  const book = sampleBook(shapes.square, photos)
  return applyCommands(book, draftBook(book, { ...usualChoices, into: 'replace', perPage }).commands)
}

export const heldOn = (book: Book, index: number): Id[] =>
  book.pages[index]!.objects.flatMap((object) =>
    object.kind === 'photo' ? (object.photoId ?? []) : [],
  )
