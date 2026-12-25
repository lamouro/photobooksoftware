import { expect, test } from 'vitest'
import { applyCommands, bleedBox, createBook, fillPages, pageSheet } from '../src/index.ts'
import { photoRecord, sampleBook, spec } from './sample-book.ts'

const withPhotos = (book: ReturnType<typeof createBook>, count: number) => {
  const photos = Array.from({ length: count }, (_, index) =>
    photoRecord(String(index).padStart(64, '0')),
  )
  return {
    ids: photos.map(({ id }) => id),
    book: applyCommands(book, [{ type: 'putPhotos', photos }]),
  }
}

test.each([
  [1, 20],
  [20, 20],
  [21, 22],
  [24, 24],
])('%i pictures in an empty book of 20 pages make %i pages', (count, pages) => {
  const { ids, book } = withPhotos(createBook(spec), count)
  const { commands, first } = fillPages(book, ids)
  const filled = applyCommands(book, commands)
  expect(first.id).toBe(book.pages[0]?.id)
  expect(filled.pages).toHaveLength(pages)
  filled.pages.slice(0, count).forEach((page, index) => {
    const { x, y, width, height } = bleedBox(pageSheet(filled, page))
    expect(page.numberHidden).toBe(true)
    expect(page.objects).toMatchObject([{ photoId: ids[index], x, y, width, height }])
  })
  expect(filled.pages.slice(count).every(({ objects }) => !objects.length)).toBe(true)
})

test('pictures go after the last used page', () => {
  const { ids, book } = withPhotos(sampleBook(), 2)
  const last = book.pages.findLastIndex(({ objects }) => objects.length > 0)
  const { commands, first } = fillPages(book, ids)
  const filled = applyCommands(book, commands)
  expect(first.id).toBe(filled.pages[last + 1]?.id)
  expect(filled.pages.slice(0, last + 1)).toEqual(book.pages.slice(0, last + 1))
})
