import assert from 'node:assert/strict'
import { check, pdf } from './pdf.ts'

const jpeg2000 = Buffer.from(
  '0000000c6a5020200d0a870a00000014667479706a703220000000006a7032200000002d6a703268000000166968647200000258000002580003070700000000000f636f6c720100000000001000000000' +
    '6a703263ff4fff51002f000000000258000002580000000000000000000002580000025800000000000000000003070101070101070101',
  'hex',
).toString('latin1')
const { colors, findings } = check(
  pdf({
    page: '/Resources<</XObject<</I 100 0 R>>>>',
    content: 'q 144 0 0 144 0 0 cm /I Do Q',
    objects: [
      `<</Type/XObject/Subtype/Image/Width 600/Height 600/Filter/JPXDecode/Length ${jpeg2000.length}>>\nstream\n${jpeg2000}\nendstream`,
    ],
  }),
)
assert.ok(
  colors.includes('rgb') && findings.some(({ kind }) => kind === 'color'),
  JSON.stringify({ colors, findings }),
)
