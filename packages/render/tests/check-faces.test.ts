import { readFileSync } from 'node:fs'
import { applyCommands, type Box, type PhotoFrame, plainCrop } from '@photobook/core'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import { bookWith, photos } from '../../core/tests/book-with-frames.ts'
import { photoFrame } from '../../core/tests/sample-book.ts'
import { checkBook, describeBook } from '../src/check/index.ts'

const fonts = new Fonts()
for (const face of fonts.faces) {
  fonts.add(face, readFileSync(new URL(`../../text/fonts/${face.file}`, import.meta.url)))
}

function messagesFor(face: Box, change: Partial<PhotoFrame>): string[] {
  const photo = {
    ...photos[0]!,
    analysis: { sharpness: 1, brightness: 0.5, lookalike: '', faces: [face] },
  }
  const frame = photoFrame(photo.id, { x: 150, y: 150, width: 200, height: 200, ...change })
  const book = applyCommands(bookWith([], [frame]), [{ type: 'putPhotos', photos: [photo] }])
  return checkBook({ book, drawings: describeBook(book, fonts), fonts })
    .filter(({ check }) => check === 'CHK-9')
    .map(({ message }) => message)
}

const face = { x: 0.05, y: 0.4, width: 0.15, height: 0.2 }
const cut = 'A face in this photo is partly cut off by its frame.'

test('a face that its frame cuts is named, a whole or fully hidden one is not', () => {
  expect(messagesFor(face, {})).toEqual([cut])
  expect(messagesFor(face, { crop: { ...plainCrop, x: 0.1 } })).toEqual([])
  expect(messagesFor(face, { crop: { ...plainCrop, x: 0.9 } })).toEqual([])
  expect(messagesFor(face, { crop: { ...plainCrop, x: 0.1 }, x: 0 })).toEqual([
    'A face in this photo runs into the fold.',
  ])
})
