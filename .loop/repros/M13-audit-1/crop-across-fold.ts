import { applyTheme, themes } from '../../../packages/layouts/src/index.ts'
import { assert, framesOn, lay, layouts, run, sampleBook } from '../M12-audit-1/setup.ts'

let book = lay(sampleBook(), 1, 'spread-full', ['photo-0'])
for (const index of [1, 2])
  for (const { id, crop } of framesOn(book, index))
    book = run(book, [{ type: 'changeObjects', pageId: book.pages[index]!.id, objects: { [id]: { crop: { ...crop, zoom: 2, y: 0.3 } } } }])
const crops = (from: typeof book) => [1, 2].flatMap((index) => framesOn(from, index).map(({ crop }) => [crop.zoom, crop.y]))
const next = run(book, applyTheme(book, themes[3]!, layouts))
assert.deepEqual(crops(next), crops(book), 'the crop made by hand is kept')
