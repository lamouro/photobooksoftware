import assert from 'node:assert/strict'
import { check, height, pdf, width } from './pdf.ts'

const boxed = (box: string) =>
  check(pdf({ page: `/TrimBox[0 9 576 729]/BleedBox[${box}]`, content: '' }, 20, [width, height]))
assert.deepEqual(boxed('0 0 585 738').findings, [])
const { bleed, findings } = boxed('0 9 576 729')
assert.equal(bleed, 0)
assert.notDeepEqual(findings, [])
