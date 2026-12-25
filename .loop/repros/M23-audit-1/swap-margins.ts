import assert from 'node:assert/strict'
import { applyCommands, linkedBoxes, spreadsOf, swapSides, textArea } from '@photobook/core'
import { inStep, prose, storyOf, textBook } from '../../../packages/layouts/tests/long-text.ts'

const book = await textBook(prose(60))
const next = inStep(applyCommands(book, swapSides(book, spreadsOf(book)[2]!)))
for (const { page, box } of linkedBoxes(next, storyOf(next).id)) {
  const { x, width } = textArea(next, page)
  assert.deepEqual([page.order + 1, box.x, box.width], [page.order + 1, x, width])
}
