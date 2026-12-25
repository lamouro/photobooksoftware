import assert from 'node:assert/strict'
import { check, pdf } from './pdf.ts'

const { density, findings } = check(
  pdf({
    page: '/Resources<</Pattern<</P 100 0 R>>>>',
    content: '/Pattern cs /P scn 0 0 100 100 re f',
    objects: [
      '<</PatternType 1/PaintType 1/TilingType 1/BBox[0 0 1 1]/XStep 1/YStep 1/Matrix[100 0 0 100 0 0]/Resources<</XObject<</I 101 0 R>>>>/Length 5>>\nstream\n/I Do\nendstream',
      '<</Subtype/Image/Width 10/Height 10/BitsPerComponent 8/ColorSpace/DeviceCMYK/Length 1>>\nstream\nx\nendstream',
    ],
  }),
)
assert.equal(density, 7)
assert.ok(findings.some(({ kind }) => kind === 'resolution'))
