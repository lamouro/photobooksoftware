import { expect, test } from 'vitest'
import {
  applyCommands,
  createEditor,
  type Photo,
  type PhotoAnalysis,
  type PhotoFrame,
  pageLeft,
} from '../../../packages/core/src/index.ts'
import { bookWith, photos } from '../../../packages/core/tests/book-with-frames.ts'
import { photoFrame } from '../../../packages/core/tests/sample-book.ts'
import { partCrop, photoPart, plainCrop } from '../../../packages/core/src/crop.ts'

const analysis: PhotoAnalysis = {
  sharpness: 1,
  brightness: 0.5,
  lookalike: '',
  faces: [{ x: 0.1, y: 0.02, width: 0.1, height: 0.1 }],
  tones: { low: 0, high: 255, middle: 120, red: 1, blue: 1 },
}

test('a photo across the fold stays one picture when one half is locked', () => {
  const [photo] = photos as [Photo]
  const empty = bookWith([])
  const { width } = empty.spec.trim
  const whole = { x: 0, y: 20, width: 2 * width, height: 200 }
  const half = { x: 0, y: 20, width, height: 200 }
  const crops = [0, width].map((x) => partCrop(photo, whole, { ...half, x }, plainCrop))
  const start = bookWith(
    [photoFrame(photo.id, { ...half, groupId: 'across', crop: crops[0]! })],
    [photoFrame(photo.id, { ...half, groupId: 'across', crop: crops[1]! })],
  )
  const two = start.pages[2]!
  const id = two.objects[0]!.id
  const editor = createEditor(
    applyCommands(start, [
      { type: 'changeObjects', pageId: two.id, objects: { [id]: { locked: true } } },
    ]),
    () => Promise.resolve({ saved: true, lowSpace: false } as const),
  )
  const top = (page: number) => {
    const { book } = editor.state().history
    const frame = book.pages[page]!.objects[0] as PhotoFrame
    const corner = { x: 0, y: 0, width: 1, height: 1 }
    const box = photoPart(book.photos[photo.id]!, frame, frame.crop, corner)
    return [box[0]!.x + pageLeft(book, book.pages[page]!), box[0]!.y].map((n) => Math.round(n))
  }
  expect(top(1)).toEqual(top(2))
  editor.changePhotosQuietly({ [photo.id]: { analysis } })
  expect(top(1)).toEqual(top(2))
})
