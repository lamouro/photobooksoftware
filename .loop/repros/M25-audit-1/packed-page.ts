import assert from 'node:assert/strict'
import { check, pdf } from './pdf.ts'

const content = `${Buffer.from('BT /F 12 Tf 1 0 0 rg (Hello) Tj ET').toString('hex')}>`
const page = '/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>'
const { findings } = check(pdf({ page, content, filter: '/Filter/ASCIIHexDecode' }))
assert.notDeepEqual(findings, [])
