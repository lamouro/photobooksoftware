import assert from 'node:assert/strict'
import { findingsForOwn, magazine } from './own-files.ts'

assert.deepEqual(await findingsForOwn(magazine(), 'cover'), [])
