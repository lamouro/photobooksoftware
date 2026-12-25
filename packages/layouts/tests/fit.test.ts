import { readFile } from 'node:fs/promises'
import { applyCommands, type Book, center, createBook, type TextBox } from '@photobook/core'
import { layoutBox } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import { pageId, spec, textBox } from '../../core/tests/sample-book.ts'
import { growToFit, shrinkToFit } from '../src/index.ts'

const fonts = new Fonts()
await fonts.load(createBook(spec).styles, [], (file) => readFile(`packages/text/fonts/${file}`))

function bookWith(words: number, change: Partial<TextBox> = {}): Book {
  const book = createBook(spec)
  const text = Array.from({ length: words }, (_, index) => `word${index}`).join(' ')
  return applyCommands(book, [
    {
      type: 'putStories',
      stories: [{ id: 's', paragraphs: [{ styleId: 'body', runs: [{ text }] }] }],
    },
    {
      type: 'addObjects',
      pageId: pageId(book, 1),
      objects: [{ ...textBox('s'), id: 'box', ...change }],
    },
  ])
}
const boxOn = (book: Book) => book.pages[1]!.objects[0] as TextBox
const fits = (book: Book) => layoutBox(book, book.pages[1]!, boxOn(book), fonts).overflow === null
const grown = (book: Book) => applyCommands(book, growToFit(book, pageId(book, 1), 'box', fonts))

test('the box grows downward until its text fits', () => {
  const book = bookWith(120)
  expect(fits(book)).toBe(false)
  const next = grown(book)
  expect(fits(next)).toBe(true)
  expect(boxOn(next)).toMatchObject({ x: 10, y: 20, width: 200 })
  expect(growToFit(next, pageId(next, 1), 'box', fonts)).toEqual([])
})

test('a box near the bottom moves up instead of leaving the safe area', () => {
  const next = grown(bookWith(120, { y: 600, height: 60 }))
  const { y, height } = boxOn(next)
  expect(fits(next)).toBe(true)
  expect(y + height).toBeCloseTo(720 - 18)
})

test('text too long for the page fills the safe area and stays marked', () => {
  const next = grown(bookWith(1500))
  expect(boxOn(next)).toMatchObject({ y: 18, height: 684 })
  expect(fits(next)).toBe(false)
})

test('columns and turned boxes grow too, and a turned box keeps its top edge', () => {
  expect(fits(grown(bookWith(90, { columns: 3, columnGap: 6 })))).toBe(true)
  const next = grown(bookWith(120, { angle: 90, x: 300, y: 300 }))
  expect(fits(next)).toBe(true)
  const { height } = boxOn(next)
  expect(center(boxOn(next))).toEqual({
    x: expect.closeTo(400 + 75 - height / 2) as number,
    y: expect.closeTo(375) as number,
  })
})

test('shrinking makes only the chosen text smaller', () => {
  const book = bookWith(60)
  const [command] = shrinkToFit(book, pageId(book, 1), fonts, ({ id }) => id === 'box')
  expect(fits(applyCommands(book, [command!]))).toBe(true)
  expect(shrinkToFit(book, pageId(book, 1), fonts, ({ id }) => id === 'other')).toEqual([])
})
