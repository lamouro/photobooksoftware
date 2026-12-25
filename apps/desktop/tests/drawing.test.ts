import { readFile } from 'node:fs/promises'
import { type Page, bleedBox } from '@photobook/core'
import { pagesPdf } from '@photobook/export'
import { describePage, type PageDrawing, printedItems } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import { pageBook } from './drawing/samples.ts'

const book = pageBook(8)
const fonts = new Fonts()
await fonts.load(book.styles, Object.values(book.stories), (file) =>
  readFile(`packages/text/fonts/${file}`),
)
const pageAt = (index: number): Page => {
  const page = book.pages[index]
  if (!page) throw new Error('No page')
  return page
}
const describe = (page: Page) => describePage(book, page, fonts)
const words = ({ items }: PageDrawing) =>
  items.flatMap((item) => (item.kind === 'text' ? item.lines.map(({ text }) => text) : []))

test('the bleed follows the side of the page', () => {
  expect(describe(pageAt(0)).bleed).toEqual({ top: 9, right: 9, bottom: 9, left: 0 })
  expect(describe(pageAt(1)).bleed).toEqual({ top: 9, right: 0, bottom: 9, left: 9 })
  expect(bleedBox(describe(pageAt(1)))).toEqual({ x: -9, y: -9, width: 509, height: 438 })
})

test('empty frames are for the editor only and never printed', () => {
  const drawing = describe(pageAt(0))
  expect(drawing.items.filter(({ kind }) => kind === 'emptyFrame')).toHaveLength(1)
  expect(printedItems(drawing).some((item) => 'editorOnly' in item)).toBe(false)
  expect(printedItems(drawing)).toHaveLength(drawing.items.length - 1)
})

test('a frame whose photo is gone is marked, not drawn', () => {
  const { photos: _photos, ...rest } = book
  const drawing = describePage({ ...rest, photos: {} }, pageAt(1), fonts)
  const gone = drawing.items.filter((item) => item.kind === 'emptyFrame' && item.missingPhoto)
  expect(gone).toHaveLength(1)
})

test('hidden objects are left out and text that does not fit is marked', () => {
  const page = pageAt(4)
  const hidden = { ...page, objects: page.objects.map((object) => ({ ...object, hidden: true })) }
  expect(describe(hidden).items.every(({ objectId }) => objectId === null)).toBe(true)
  const short = {
    ...page,
    objects: page.objects.map((object) =>
      object.kind === 'text' ? { ...object, height: 20 } : object,
    ),
  }
  expect(describe(short).items.some(({ kind }) => kind === 'overflow')).toBe(true)
})

test('page numbers follow the settings', () => {
  expect(words(describe(pageAt(1))).at(-1)).toBe('2')
  expect(words(describe({ ...pageAt(1), numberHidden: true })).at(-1)).not.toBe('2')
})

test('colors stay as entered and the description is plain data', () => {
  const drawings = book.pages.map(describe)
  expect(JSON.parse(JSON.stringify(drawings))).toEqual(drawings)
  expect(JSON.stringify(drawings)).toContain('"space":"cmyk"')
})

test('the PDF has one page for each description, at trim plus bleed', async () => {
  const drawing = { ...describe(pageAt(0)), items: [] }
  const pdf = await pagesPdf([drawing, drawing], {
    fonts,
    picture: () => Promise.reject(new Error('No photo was asked for')),
  })
  const text = Buffer.from(pdf).toString('latin1')
  expect(text.match(/\/MediaBox \[0 0 509 438\]/g)).toHaveLength(2)
})
