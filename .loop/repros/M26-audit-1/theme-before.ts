import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { applyCommands, type Book } from '@photobook/core'
import { draftBook, themes, usualChoices } from '@photobook/layouts'
import { describePage } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { sampleBook } from '../../../packages/layouts/tests/samples.ts'

const start = sampleBook()
const [first] = themes
const second = themes.find(({ name }) => name === 'Night Drive')
assert.ok(first && second)
const sort = (book: Book, choices: Partial<typeof usualChoices>) =>
  applyCommands(book, draftBook(book, { ...usualChoices, into: 'replace', ...choices }).commands)
const sorted = sort(start, { theme: first, perPage: [2] })
const again = sort(sorted, { theme: second, perPage: [4], after: sorted.pages[6]!.id })
const fonts = new Fonts()
for (const { styles } of [sorted, again]) {
  await fonts.load(styles, [], (file) => readFile(`packages/text/fonts/${file}`))
}
const drawn = (book: Book) =>
  book.pages.slice(0, 7).map((page) => JSON.stringify(describePage(book, page, fonts).items))
const changed = drawn(again).flatMap((page, index) =>
  page === drawn(sorted)[index] ? [] : [index + 1],
)
assert.deepEqual(changed, [])
