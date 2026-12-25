import assert from 'node:assert/strict'
import { readRtf, wordsOf } from './rtf.ts'

const found = readRtf(
  '{\\rtf1\\ansi Before\\par{\\shp{\\*\\shpinst\\shpleft0{\\sp{\\sn shapeType}{\\sv 202}}{\\shptxt \\pard Inside the box\\par}}}After\\par}',
)
const isKept = wordsOf(found).join(' ').includes('Inside the box')
assert.ok(isKept || found.leftOut.textBoxes, `kept ${wordsOf(found)}, listed ${JSON.stringify(found.leftOut)}`)
