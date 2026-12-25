import assert from 'node:assert/strict'
import { readRtf } from './rtf.ts'

const { pictures, leftOut } = readRtf(
  '{\\rtf1\\ansi Before\\par{\\shp{\\*\\shpinst\\shpleft0{\\sp{\\sn shapeType}{\\sv 75}}{\\sp{\\sn pib}{\\sv {\\pict\\pngblip 89504e470d0a1a0a010203}}}}}After\\par}',
)
assert.ok(pictures.length || leftOut.pictures, `${pictures.length} pictures, listed ${JSON.stringify(leftOut)}`)
