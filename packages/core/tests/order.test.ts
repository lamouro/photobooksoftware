import { expect, test } from 'vitest'
import {
  applyCommands,
  type Book,
  type BookSpec,
  createBook,
  isBook,
  orderChecklist,
  orderNotes,
  startHistory,
  edit,
  undo,
  redo,
  isChange,
} from '../src/index.ts'
import { sampleBook, spec } from './sample-book.ts'

const inches = (width: number, height: number) => ({ width: width * 72, height: height * 72 })
const sizes: [BookSpec['size'], ReturnType<typeof inches>, string][] = [
  ['5x5', inches(5, 5), '5 × 5 in, printed at 5.00 × 5.00 in'],
  ['7x7', inches(6.75, 6.63), '7 × 7 in, printed at 6.75 × 6.63 in'],
  ['8x10', inches(8, 10), '8 × 10 in portrait, printed at 8.00 × 10.00 in'],
  ['10x8', inches(9.5, 8), '10 × 8 in landscape, printed at 9.50 × 8.00 in'],
  ['12x12', inches(11.75, 11.75), '12 × 12 in, printed at 11.75 × 11.75 in'],
  ['13x11', inches(12.5, 10.63), '13 × 11 in landscape, printed at 12.50 × 10.63 in'],
]
const covers: [BookSpec['cover'], BookSpec['paper'], string, string][] = [
  ['softcover', 'standard', 'Softcover', 'Standard'],
  ['softcover', 'premium', 'Softcover', 'Premium'],
  ['hardcover', 'standard', 'Printed hardcover', 'Standard'],
  ['dustjacket', 'premium', 'Hardcover with dust jacket', 'Premium'],
  ['layflat', 'layflat', 'Layflat', 'Layflat'],
]

test.each(
  sizes.flatMap(([size, trim, name]) =>
    covers.map(([cover, paper, coverName, paperName]) => ({
      choice: { ...spec, size, trim, cover, paper },
      wanted: [name, coverName, paperName, '20'],
      label: `${size} ${cover} ${paper}`,
    })),
  ),
)('the order checklist matches a $label book', ({ choice, wanted }) => {
  const book = createBook(choice, { title: 'Trip' })
  expect(orderChecklist(book).map(({ value }) => value)).toEqual(wanted)
  const notes = orderNotes(book, false)
  for (const value of wanted) expect(notes).toContain(value)
})

test('order notes say what is in the files', () => {
  const book = createBook(
    { ...spec, profile: { ...spec.profile, exportedCover: inches(17, 11), spineWidth: 36 } },
    { title: 'Trip' },
  )
  expect(orderNotes(book, true)).toContain('Spine: 0.50 in')
  expect(orderNotes(book, true)).toContain('cover.pdf holds the whole cover')
  expect(orderNotes(book, false)).toContain('The cover is not included.')
})

test('accepted warnings and orders are kept in the book and can be undone', () => {
  const start = sampleBook()
  const values: Partial<Book> = {
    acceptedWarnings: { 'CHK-9:text': 'abc' },
    orders: [{ id: 'one', number: '1234', placedOn: '2026-12-25' }],
    aiTexts: { story: 'A caption' },
  }
  const history = edit(startHistory(start), [{ type: 'changeBook', values }])
  expect(history.book).toMatchObject(values)
  expect(isBook(history.book)).toBe(true)
  const [step] = history.steps
  expect(isChange(step?.forward)).toBe(true)
  expect(isChange(step?.reverse)).toBe(true)
  expect(undo(history).book.orders).toEqual([])
  expect(redo(undo(history)).book).toMatchObject(values)
  const wrong = { orders: [{ id: 'one', number: 5 }] } as unknown as Partial<Book>
  expect(() => applyCommands(start, [{ type: 'changeBook', values: wrong }])).toThrow()
})
