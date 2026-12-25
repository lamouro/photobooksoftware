import assert from 'node:assert/strict'
import { countAfter } from './page.ts'

const page = ['photo-0', 'photo-0', 'photo-1'].map((photoId) => ({ photoId }))
assert.equal(countAfter(page, 1), 1)
assert.equal(countAfter(page, 2), 2)
