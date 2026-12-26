import { applyCommands } from '@photobook/core'
import { layouts, placeOnPage } from '@photobook/layouts'
import { photoFrame } from '../../../packages/core/tests/sample-book.ts'
import { sampleBook } from '../../../packages/layouts/tests/samples.ts'

const book = sampleBook()
const pageId = book.pages[3]!.id
const objects = [0, 1].map((index) => ({
  ...photoFrame(`photo-${index}`),
  id: `mine-${index}`,
  x: 30 + index * 140,
  y: 30 + index * 110,
  width: 120,
  height: 90,
}))
const arranged = applyCommands(book, [{ type: 'addObjects', pageId, objects }])
const boxes = (from: typeof book) =>
  JSON.stringify(from.pages[3]!.objects.map(({ x, y, width, height }) => [x, y, width, height]))
const after = applyCommands(arranged, placeOnPage(arranged, pageId, ['photo-of-another-book'], layouts))
if (boxes(after) !== boxes(arranged)) {
  console.error(`no photo was added, yet the page was arranged again: ${boxes(arranged)} became ${boxes(after)}`)
  process.exit(1)
}
