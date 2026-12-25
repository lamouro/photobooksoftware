import { applyCommands, type PhotoFrame } from '@photobook/core'
import { changePhotoCount, layouts, photoCount } from '@photobook/layouts'
import { photoFrame } from '../../../packages/core/tests/sample-book.ts'
import { sampleBook } from '../../../packages/layouts/tests/samples.ts'

export function countAfter(frames: Partial<PhotoFrame>[], count: number): number {
  const book = sampleBook()
  const at = 3
  const pageId = book.pages[at]!.id
  const objects = frames.map((frame, index) => ({
    ...photoFrame('photo-0'),
    x: 30 + index * 40,
    y: 30 + index * 40,
    ...frame,
  }))
  const filled = applyCommands(book, [{ type: 'addObjects', pageId, objects }])
  const next = applyCommands(filled, changePhotoCount(filled, pageId, count, layouts))
  return photoCount(next, next.pages[at]!)
}
