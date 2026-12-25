import { resizeBook } from '../../../packages/layouts/src/index.ts'
import { assert, framesOn, lay, layouts, run, sampleBook } from '../M12-audit-1/setup.ts'

let book = lay(sampleBook(), 1, 'spread-full', ['photo-0'])
for (const index of [1, 2])
  for (const { id, look } of framesOn(book, index))
    book = run(book, [{ type: 'changeObjects', pageId: book.pages[index]!.id, objects: { [id]: { look: { ...look, filter: 'mono' } } } }])
const resized = resizeBook(book, { size: '10x8', cover: 'softcover', paper: 'standard' }, layouts)
assert.ok('commands' in resized)
const next = run(book, resized.commands)
assert.deepEqual([1, 2].flatMap((index) => framesOn(next, index).map(({ look }) => look.filter)), ['mono', 'mono'])
