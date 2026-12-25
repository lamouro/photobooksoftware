import {
  applyCommands,
  type Book,
  createBook,
  includedProfiles,
  makeSpec,
  type Notebook,
} from '@photobook/core'
import { expect, test } from 'vitest'
import { fontsFor } from '../../export/tests/books.ts'
import { bounds, describePage, type ShapeItem } from '../src/index.ts'

const make = (values: Partial<Notebook>): Book => {
  const book = createBook(
    makeSpec({
      size: 'notebook-6x9',
      cover: 'softcover',
      paper: 'standard',
      profile: includedProfiles[0]!,
    }),
  )
  return applyCommands(book, [
    { type: 'changeBook', values: { notebook: { ...book.notebook!, ...values } } },
  ])
}
const drawn = async (book: Book, index: number) =>
  describePage(book, book.pages[index]!, await fontsFor(book)).items
const shapes = async (book: Book, index = 3) =>
  (await drawn(book, index)).filter((item): item is ShapeItem => item.kind === 'shape')
const words = async (book: Book, index: number) =>
  (await drawn(book, index)).flatMap((item) =>
    item.kind === 'text' ? item.lines.map(({ runs }) => runs.map(({ text }) => text).join('')) : [],
  )
const rowsIn = (items: ShapeItem[]) =>
  items.flatMap(({ path }) => path.flatMap((step) => (step[0] === 'M' ? [step[2]] : [])))

test('lines follow the spacing, the margin and the color', async () => {
  const color = { space: 'cmyk', c: 60, m: 0, y: 0, k: 0 } as const
  const book = make({ spacing: 18, margin: 54, color })
  const [lines, ...rest] = await shapes(book)
  expect(rest).toEqual([])
  expect(lines?.stroke).toEqual({ color, width: 0.5 })
  const rows = rowsIn([lines!])
  expect(rows).toHaveLength(30)
  expect(rows[0]).toBe(72)
  expect(rows.at(-1)).toBe(594)
  expect(bounds(lines!.path, lines!.matrix)).toMatchObject({ x: 54, width: 324 })
})

test('the margin never goes under the safe margin of the printer', async () => {
  const [lines] = await shapes(make({ margin: 0 }))
  expect(bounds(lines!.path, lines!.matrix).x).toBe(18)
})

test('a grid closes on every side, and dots sit where its lines cross', async () => {
  const [grid] = await shapes(make({ design: 'grid', spacing: 36, margin: 36 }))
  const [dots] = await shapes(make({ design: 'dotted', spacing: 36, margin: 36 }))
  expect(rowsIn([grid!])).toHaveLength(17 + 11)
  expect(rowsIn([dots!])).toHaveLength(17 * 11)
  expect(bounds(grid!.path, grid!.matrix)).toEqual({ x: 36, y: 36, width: 360, height: 576 })
})

test('blank pages draw nothing, and the design is never copied to a page', async () => {
  expect(await shapes(make({ design: 'blank' }))).toEqual([])
  const book = make({ design: 'grid' })
  expect(JSON.stringify(book).length).toBeLessThan(25_000)
})

test('a planner writes its months and days', async () => {
  const book = make({ design: 'week', startsOn: '2028-02-29' })
  expect(await words(book, 1)).toEqual([
    'February – March 2028',
    'Monday 28',
    'Tuesday 29',
    'Wednesday 1',
  ])
  expect(await words(book, 2)).toEqual([
    'March 2028',
    'Thursday 2',
    'Friday 3',
    'Saturday 4',
    'Sunday 5',
  ])
  const year = await words(book, 0)
  expect(year[0]).toBe('2028 – 2029')
  expect(year.filter((each) => each === '29')).toHaveLength(12)
  expect(year.filter((each) => each === '30')).toHaveLength(11)
  expect(await words(make({ design: 'week' }), 1)).toEqual(['Monday', 'Tuesday', 'Wednesday'])
  expect(await words(make({ design: 'diary', startsOn: '2028-02-28' }), 1)).toEqual([
    'Tuesday, February 29, 2028',
  ])
})
