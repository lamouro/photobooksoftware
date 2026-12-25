import assert from 'node:assert/strict'
import { findingsForOwn, spreads } from './own-files.ts'

assert.deepEqual(await findingsForOwn(spreads(), 'pages'), [])
