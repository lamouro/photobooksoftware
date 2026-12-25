import { redoSpread } from '../../../packages/layouts/src/index.ts'
import { assert, framesOn, lay, run, sampleBook } from './setup.ts'

const book = lay(sampleBook(), 1, 'two-side-by-side', ['photo-0', 'photo-1'])
const mono = run(book, [{
  type: 'changeObjects',
  pageId: book.pages[1]!.id,
  objects: Object.fromEntries(framesOn(book, 1).map(({ id, look }) => [id, { look: { ...look, filter: 'mono' as const } }])),
}])
for (let turn = 0; turn < 6; turn += 1) {
  const next = run(mono, redoSpread(mono, mono.pages[1]!.id, turn))
  const looks = [1, 2].flatMap((index) => framesOn(next, index).map(({ look }) => look.filter))
  assert.deepEqual(looks, ['mono', 'mono'], `turn ${turn}`)
}
