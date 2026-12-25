import { describePage } from '../../../packages/render/src/index.ts'
import { assert, fonts, run, sampleBook } from './setup.ts'

const plain = sampleBook()
const book = run(plain, [
  { type: 'changeBook', values: { header: { field: 'bookTitle', edge: 'top' }, pageNumbers: { ...plain.pageNumbers, shown: true } } },
  { type: 'changePage', pageId: plain.pages[2]!.id, values: { numberHidden: true } },
])
const words = describePage(book, book.pages[2]!, fonts).items.flatMap((item) => (item.kind === 'text' ? item.lines.map(({ text }) => text) : []))
assert.deepEqual(words, [book.title], 'only the page number is hidden')
