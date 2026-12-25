import { expect, test } from 'vitest'
import {
  applyCommands,
  barsOf,
  bounds,
  coverGeometry,
  drawBarcode,
  hasBarcode,
  type Isbn,
  readIsbn,
  removeBarcode,
} from '../src/index.ts'
import { sampleBook } from './sample-book.ts'

const known = '978-3-16-148410-0'

test.each([
  [known, '9783161484100', known],
  ['ISBN: 978 3 16 148410 0 ', '9783161484100', known],
  ['ISBN-13 9783161484100', '9783161484100', '9783161484100'],
  ['0-306-40615-2', '9780306406157', '978-0-306-40615-7'],
  ['isbn 080442957x', '9780804429573', '978-0804429573'],
  ['979-10-90636-07-1', '9791090636071', '979-10-90636-07-1'],
])('%s is read', (text, digits, written) => {
  expect(readIsbn(text)).toEqual({ digits, written })
})

test.each([
  ['', 'length'],
  ['978316148410', 'length'],
  ['97831614841000', 'length'],
  ['978-3-16-14841O-0', 'length'],
  ['978-3-16-148410-1', 'digit'],
  ['978-3-16-184410-0', 'digit'],
  ['0-306-40615-3', 'digit'],
  ['4006381333931', 'kind'],
])('%s is refused', (text, problem) => {
  expect(readIsbn(text)).toBe(problem)
})

test('every single wrong digit is noticed', () => {
  const right = '9783161484100'
  for (let index = 3; index < 13; index++) {
    for (let digit = 0; digit < 10; digit++) {
      const typed = right.slice(0, index) + digit + right.slice(index + 1)
      expect(typeof readIsbn(typed)).toBe(typed === right ? 'object' : 'string')
    }
  }
})

test('the bars fill 95 modules with 30 bars', () => {
  const bars = barsOf('9783161484100')
  expect(bars).toHaveLength(30)
  expect(bars.at(-1)).toEqual({ at: 94, width: 1, isGuard: true })
})

test('it lands in the barcode area, is replaced and is taken away', () => {
  const book = sampleBook()
  const before = book.cover.objects.length
  const add = (from: typeof book, text: string) =>
    applyCommands(from, drawBarcode(from, readIsbn(text) as Isbn))
  const one = add(book, known)
  const two = add(one, '0-306-40615-2')
  expect(two.cover.objects).toHaveLength(one.cover.objects.length)
  const { barcode } = coverGeometry(book)
  for (const object of two.cover.objects.slice(before)) {
    const box = bounds(object)
    expect(box.x).toBeGreaterThanOrEqual(barcode.x)
    expect(box.y).toBeGreaterThanOrEqual(barcode.y)
    expect(box.x + box.width).toBeLessThanOrEqual(barcode.x + barcode.width)
    expect(box.y + box.height).toBeLessThanOrEqual(barcode.y + barcode.height)
  }
  const none = applyCommands(two, removeBarcode(two))
  expect(hasBarcode(two)).toBe(true)
  expect(hasBarcode(none)).toBe(false)
  expect(none.cover.objects).toEqual(book.cover.objects)
  expect(removeBarcode(none)).toEqual([])
})
