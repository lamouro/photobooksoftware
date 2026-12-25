import { resizeBook } from '../../../packages/layouts/src/index.ts'
import { assert, lay, layouts, run, sampleBook, textsOn, typed, wordsOf } from '../M12-audit-1/setup.ts'

const start = lay(sampleBook(), 1, 'spread-facing', ['photo-0', 'photo-1'])
const book = typed(start, textsOn(start, 1)[0]!.storyId, 'Grandma at the lake')
const resized = resizeBook(book, { size: '10x8', cover: 'softcover', paper: 'standard' }, layouts)
assert.ok('commands' in resized)
assert.match(wordsOf(run(book, resized.commands)), /Grandma at the lake/, 'the typed caption is still in the book')
