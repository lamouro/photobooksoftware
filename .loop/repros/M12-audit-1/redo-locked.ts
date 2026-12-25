import { redoSpread } from '../../../packages/layouts/src/index.ts'
import { assert, framesOn, lay, run, sampleBook } from './setup.ts'

const book = lay(sampleBook(), 1, 'two-side-by-side', ['photo-0', 'photo-1'])
const [first] = framesOn(book, 1)
const locked = run(book, [{ type: 'changeObjects', pageId: book.pages[1]!.id, objects: { [first!.id]: { locked: true } } }])
const next = run(locked, redoSpread(locked, locked.pages[1]!.id, 0))
const shown = [1, 2].flatMap((index) => framesOn(next, index).map(({ photoId }) => photoId)).toSorted()
assert.deepEqual(shown, ['photo-0', 'photo-1'], 'each photo is on the spread once')
