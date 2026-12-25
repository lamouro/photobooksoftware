import assert from 'node:assert/strict'
import { check, pdf } from './pdf.ts'

const { findings } = check(pdf({ content: 'this is not packed data', filter: '/Filter/FlateDecode' }))
assert.notDeepEqual(findings, [])
