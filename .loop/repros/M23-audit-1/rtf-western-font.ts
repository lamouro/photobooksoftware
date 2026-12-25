import assert from 'node:assert/strict'
import { readRtf, wordsOf } from './rtf.ts'

const found = readRtf(
  "{\\rtf1\\ansi\\ansicpg1251\\deff0{\\fonttbl{\\f0\\fnil\\fcharset0 Calibri;}{\\f1\\fnil\\fcharset204 Calibri;}}\\pard\\f0 caf\\'e9 \\f1\\'e9\\par}",
)
assert.deepEqual(wordsOf(found), ['café й'])
