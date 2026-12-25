import { applyTheme, recolorTheme, themes } from '../../../packages/layouts/src/index.ts'
import { assert, layouts, run, sampleBook } from '../M12-audit-1/setup.ts'

const night = themes[3]!
const red = { space: 'cmyk', c: 0, m: 90, y: 80, k: 0 } as const
let book = run(sampleBook(), applyTheme(sampleBook(), night, layouts))
const recolor = (index: number, color: (typeof night.colors)[number]) => {
  const colors = book.theme!.colors.with(index, color)
  book = run(book, applyTheme(book, recolorTheme(book.theme!, colors), layouts))
}
recolor(1, night.colors[0]!)
recolor(0, red)
assert.deepEqual(book.theme!.colors[0], red)
assert.deepEqual(book.theme!.background, { kind: 'color', color: red }, 'the pages follow the changed color')
