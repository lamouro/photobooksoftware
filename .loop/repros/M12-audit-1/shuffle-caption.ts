import { shufflePhotos } from '../../../packages/layouts/src/index.ts'
import { assert, framesOn, lay, run, sampleBook, textsOn, typed } from './setup.ts'

const start = lay(sampleBook(), 1, 'two-big-small', ['photo-0', 'photo-1'])
const book = typed(start, textsOn(start, 1)[0]!.storyId, 'Grandma at the lake')
const captioned = (from: typeof book) => framesOn(from, 1).find(({ captionId }) => captionId)?.photoId
assert.equal(captioned(book), 'photo-1')
const next = run(book, shufflePhotos(book, book.pages[1]!.id, () => 0.5))
assert.deepEqual(framesOn(next, 1).map(({ photoId }) => photoId), ['photo-1', 'photo-0'], 'the photos changed places')
assert.equal(captioned(next), 'photo-1', 'the typed caption stays with its photo')
