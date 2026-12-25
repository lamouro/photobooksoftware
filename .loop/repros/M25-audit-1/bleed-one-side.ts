import assert from 'node:assert/strict'
import { check, pdf, spec } from './pdf.ts'

const profile = { ...spec.profile, id: 'shop', bookPrinter: false, cropMarks: true }
const marked = (bleed: string) =>
  check(pdf({ page: `/TrimBox[27 36 603 756]/BleedBox[${bleed}]`, content: '' }, 20, [639, 792]), {
    ...spec,
    profile,
  }).findings
assert.deepEqual(marked('18 27 612 765'), [])
assert.notDeepEqual(marked('27 36 612 756'), [])
