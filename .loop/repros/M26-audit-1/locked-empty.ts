import assert from 'node:assert/strict'
import { countAfter } from './page.ts'

const page = [{ photoId: 'photo-0' }, { photoId: null }, { photoId: null, locked: true }]
assert.equal(countAfter(page, 4), 4)
