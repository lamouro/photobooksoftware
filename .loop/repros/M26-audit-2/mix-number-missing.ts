import assert from 'node:assert/strict'
import { heldOn, sorted } from './sorted.ts'

const mix = [1, 2, 4, 6]
const book = sorted(100, mix, 10)
const counts = book.pages.map((_, index) => heldOn(book, index).length)
assert.equal(
  counts.reduce((sum, count) => sum + count, 0),
  100,
)
assert.deepEqual(
  mix.filter((size) => !counts.includes(size)),
  [],
)
