import assert from 'node:assert/strict'
import { readText } from '@photobook/text'
import { word } from '../../../packages/layouts/tests/import-samples.ts'

const { paragraphs, leftOut } = readText(
  word(
    '<w:p><w:r><w:t xml:space="preserve">angle </w:t></w:r><w:r><w:sym w:font="Symbol" w:char="F061"/></w:r><w:r><w:t xml:space="preserve"> = 30</w:t></w:r></w:p>',
  ),
)
const words = paragraphs.flatMap(({ runs }) => runs.map((run) => ('text' in run ? run.text : ''))).join('')
assert.ok(words !== 'angle  = 30' || Object.keys(leftOut).length > 0, `"${words}", listed ${JSON.stringify(leftOut)}`)
