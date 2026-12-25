import { readFile } from 'node:fs/promises'
import { applyCommands, type Book } from '@photobook/core'
import { describePage } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import { findLayout, layouts, layOut } from '../src/index.ts'
import { sampleBook } from './samples.ts'

const fonts = new Fonts()
await fonts.load(sampleBook().styles, [], (file) => readFile(`packages/text/fonts/${file}`))

const start = sampleBook()
const contents = findLayout(layouts, 'contents')!
const book: Book = applyCommands(start, [
  {
    type: 'changeBook',
    values: {
      title: 'Our summer',
      pageNumbers: { ...start.pageNumbers, shown: true, start: 5 },
      header: { field: 'chapterName', edge: 'top' },
      chapters: [
        { id: 'one', name: 'Beach', startPageId: start.pages[2]!.id },
        { id: 'two', name: 'Mountains', startPageId: start.pages[6]!.id },
      ],
    },
  },
  ...layOut(start, start.pages[1]!.id, contents),
])

const wordsOn = (from: Book, index: number) =>
  describePage(from, from.pages[index]!, fonts).items.flatMap((item) =>
    item.kind === 'text'
      ? [
          item.lines
            .flatMap(({ runs }) => runs.map(({ text }) => text))
            .join('')
            .trim(),
        ]
      : [],
  )

test('page numbers and the chapter name are drawn on every page', () => {
  expect(wordsOn(book, 3)).toEqual(['8', 'Beach'])
  expect(wordsOn(book, 7)).toEqual(['12', 'Mountains'])
  const hidden = applyCommands(book, [
    { type: 'changePage', pageId: book.pages[3]!.id, values: { numberHidden: true } },
  ])
  expect(wordsOn(hidden, 3)).toEqual(['Beach'])
})

test('the contents page follows the chapters', () => {
  expect(wordsOn(book, 1).join(' ')).toMatch(/7\s*Beach.*11\s*Mountains/s)
  const moved = applyCommands(book, [
    { type: 'movePages', pageIds: [book.pages[7]!.id, book.pages[8]!.id], to: 3 },
    {
      type: 'changeBook',
      values: { chapters: [{ id: 'one', name: 'Sea', startPageId: book.pages[2]!.id }] },
    },
  ])
  expect(wordsOn(moved, 1).join(' ')).toMatch(/7\s*Sea/)
  expect(wordsOn(moved, 1).join(' ')).not.toMatch(/Mountains/)
})
