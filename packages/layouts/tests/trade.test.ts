import { applyCommands, type Book, insideMargin } from '@photobook/core'
import { checkBook, describeBook } from '@photobook/render/check'
import { expect, test } from 'vitest'
import { layouts, resizeBook, spacingOf } from '../src/index.ts'
import { fonts, prose, textBook, tradeBook } from './long-text.ts'
import { sampleBook } from './samples.ts'

const resized = (book: Book, choices: Parameters<typeof resizeBook>[1]): Book => {
  const result = resizeBook(book, choices, layouts)
  if ('problem' in result) throw new Error(result.problem)
  return applyCommands(book, result.commands)
}
const mono = { size: 'trade-5x8', cover: 'softcover', paper: 'standard', inside: 'mono' } as const

test('layouts stay clear of the fold margin of a trade book', async () => {
  const book = await tradeBook()
  expect(spacingOf(book, book.pages[0]!.id).margin).toBeGreaterThanOrEqual(insideMargin(book))
})

test('changing the size keeps black and white pages, and a photo book drops them', () => {
  const photoBook = sampleBook()
  const pages = Array.from({ length: 4 }, () => ({ ...photoBook.pages[0]!, objects: [] }))
  const longer = applyCommands(photoBook, [
    { type: 'addPages', at: 20, pages: pages.map((page, index) => ({ ...page, id: `p${index}` })) },
  ])
  const book = resized(longer, mono)
  expect(book.spec).toMatchObject({ size: 'trade-5x8', inside: 'mono' })
  const wider = resized(book, { size: 'trade-6x9', cover: 'softcover', paper: 'standard' })
  expect(wider.spec.inside).toBe('mono')
  expect(resized(wider, { ...mono, size: 'trade-6x9', inside: 'color' }).spec.inside).toBe('color')
  expect(resized(wider, { ...mono, size: '8x10' }).spec).not.toHaveProperty('inside')
})

test('the book check has nothing to say about text that flows inside its margins', async () => {
  const book = await textBook(prose(60))
  const warnings = checkBook({ book, drawings: describeBook(book, fonts), fonts })
  expect(warnings.filter(({ objectId }) => objectId).map(({ message }) => message)).toEqual([])
})
