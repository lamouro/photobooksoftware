import { applyTheme, themes } from '../../../packages/layouts/src/index.ts'
import { describePage } from '../../../packages/render/src/index.ts'
import { assert, fonts, layouts, run, sampleBook } from '../M12-audit-1/setup.ts'

const plain = sampleBook()
const book = run(plain, [
  { type: 'changeBook', values: { pageNumbers: { ...plain.pageNumbers, shown: true } } },
  { type: 'changePage', pageId: plain.pages[1]!.id, values: { locked: true } },
])
const words = (from: typeof book) =>
  describePage(from, from.pages[1]!, fonts).items.flatMap((item) => (item.kind === 'text' ? item.lines.flatMap(({ runs }) => runs.map(({ color, face, text }) => [text, face.family, color])) : []))
const next = run(book, applyTheme(book, themes.find(({ name }) => name === 'Night Drive')!, layouts))
assert.deepEqual(words(next), words(book), 'the locked page looks the same after a theme change')
