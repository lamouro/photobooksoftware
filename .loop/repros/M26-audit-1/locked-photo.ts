import assert from 'node:assert/strict'
import { countAfter } from './page.ts'

const page = ['photo-0', 'photo-1', 'photo-2'].map((photoId, index) => ({
  photoId,
  locked: index === 0,
}))
assert.equal(countAfter(page, 2), 2)
assert.equal(countAfter(page, 1), 1)
