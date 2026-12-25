import {
  applyCommands,
  type Book,
  insideMargin,
  linkedBoxes,
  spreadsOf,
  swapSides,
  textArea,
} from '@photobook/core'
import { checkBook, describeBook } from '@photobook/render/check'
import { expect, test } from 'vitest'
import { changeSpec, layouts, resizeBook, spacingOf } from '../src/index.ts'
import { fonts, inStep, prose, storyOf, textBook, tradeBook } from './long-text.ts'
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

const outsideMargins = (book: Book) =>
  linkedBoxes(book, storyOf(book).id).flatMap(({ page, box: { x, y, width, height } }) => {
    const area = textArea(book, page)
    const isRight = [x - area.x, y - area.y, width - area.width, height - area.height].every(
      (by) => Math.abs(by) < 0.01,
    )
    return isRight ? [] : [page.order + 1]
  })

test('text that flows follows its margins to the other side of the fold', async () => {
  const book = await textBook(prose(60))
  const swapped = applyCommands(book, swapSides(book, spreadsOf(book)[2]!))
  expect(outsideMargins(swapped)).toEqual([4, 5])
  expect(outsideMargins(inStep(swapped))).toEqual([])
  const pageIds = [book.pages[3]!.id]
  const moved = applyCommands(book, [{ type: 'movePages', pageIds, to: 8 }])
  expect(outsideMargins(moved).length).toBeGreaterThan(2)
  expect(outsideMargins(inStep(moved))).toEqual([])
})

test('text that flows follows its margins after another size, also when the book grows', async () => {
  const book = await textBook(prose(100), 'trade-8x10')
  const small = resized(book, { size: 'trade-5x8', cover: 'softcover', paper: 'standard' })
  expect(outsideMargins(small)).toEqual([])
  const longer = { ...storyOf(small), paragraphs: prose(560) }
  const grown = inStep(applyCommands(inStep(small), [{ type: 'putStories', stories: [longer] }]))
  expect(grown.pages.length).toBeGreaterThan(150)
  expect(outsideMargins(grown)).toEqual([])
}, 60_000)

test('text that flows follows a printer that asks for wider margins', async () => {
  const book = await textBook(prose(20))
  const profile = { ...book.spec.profile, safeMargin: 60 }
  expect(outsideMargins(applyCommands(book, changeSpec(book, { profile })))).toEqual([])
})
