import {
  applyCommands,
  type Book,
  changePhotosQuietly,
  countLostFaces,
  type Photo,
  type PhotoFrame,
  startHistory,
} from '@photobook/core'
import { expect, test } from 'vitest'
import {
  applyLayout,
  findLayout,
  layouts,
  photoStacks,
  respace,
  shufflePhotos,
} from '../src/index.ts'
import { pageId, sampleBook, samplePhoto, shapes } from './samples.ts'

const analysis = {
  sharpness: 0.8,
  brightness: 0.5,
  lookalike: '0123456789abcdef',
  faces: [{ x: 0.02, y: 0.05, width: 0.12, height: 0.16 }],
}

test('of two alike photos the one that shows a face is best', () => {
  const photos = [
    samplePhoto(0, {
      takenAt: '2026-06-01T10:00:00',
      analysis: { ...analysis, faces: [], sharpness: 0.85 },
    }),
    samplePhoto(0, { id: 'smiling', takenAt: '2026-06-01T10:00:04', analysis }),
  ]
  expect(photoStacks(photos)).toMatchObject([{ best: 'smiling' }])
})

test('layouts, spacing, shuffling and a new layout never cut a face near the corner', () => {
  const photos: Photo[] = [0, 1, 2, 3].map((index) =>
    samplePhoto(index, { analysis, enhance: 0.7 }),
  )
  const start = sampleBook(shapes.portrait, photos)
  const id = pageId(start, 1)
  const four = layouts.filter(
    ({ kind, slots }) =>
      kind === 'page' && slots.filter((slot) => slot.kind === 'photo').length === 4,
  )
  expect(four.length).toBeGreaterThan(1)
  let book = start
  const photoIds = photos.map((photo) => photo.id)
  const check = () => {
    const frames = book.pages[1]!.objects.filter(
      (object): object is PhotoFrame => object.kind === 'photo' && object.photoId !== null,
    )
    expect(frames).toHaveLength(4)
    for (const frame of frames) {
      expect(countLostFaces(book.photos[frame.photoId!]!, frame, frame.crop)).toBe(0)
      expect(frame.look.enhance).toBe(0.7)
    }
  }
  for (const [index, layout] of four.entries()) {
    const chosen = index ? {} : { photoIds }
    book = applyCommands(book, applyLayout(book, id, layout, chosen).commands)
    check()
    book = applyCommands(book, respace(book, id, { gap: 30, margin: 50 }, layouts).commands)
    check()
    book = applyCommands(
      book,
      shufflePhotos(book, id, () => 0.5),
    )
    check()
  }
})

test('a photo across the fold keeps a face out of the binding', () => {
  const photo = samplePhoto(0, {
    width: 6000,
    height: 2400,
    analysis: { ...analysis, faces: [{ x: 0.46, y: 0.4, width: 0.08, height: 0.2 }] },
  })
  const start = sampleBook(shapes.portrait, [photo])
  const layout = layouts.find(
    ({ kind, slots }) =>
      kind === 'spread' && slots.filter((slot) => slot.kind === 'photo').length === 1,
  )!
  expect(findLayout(layouts, layout.id)).toBe(layout)
  const { commands } = applyLayout(start, pageId(start, 1), layout, { photoIds: [photo.id] })
  const frames = applyCommands(start, commands).pages.flatMap(({ objects }) =>
    objects.filter((object): object is PhotoFrame => object.kind === 'photo'),
  )
  expect(frames).toHaveLength(2)
  expect(
    frames.map((frame) => countLostFaces(photo, frame, frame.crop)).toSorted((a, b) => a - b),
  ).toEqual([0, 1])
})

const cropsIn = (book: Book) =>
  book.pages.flatMap(({ objects }) =>
    objects.flatMap((object) => (object.kind === 'photo' ? [object.crop] : [])),
  )

test('faces found after a layout was applied move both halves of a photo across the fold', () => {
  const late = { ...analysis, tones: { low: 0, high: 255, middle: 120, red: 1, blue: 1 } }
  const photos = [0, 1, 2, 3].map((index) => samplePhoto(index, { width: 3000, height: 3000 }))
  const start = sampleBook(shapes.portrait, photos)
  const id = pageId(start, 1)
  const photoIds = photos.map((photo) => photo.id)
  const known = Object.fromEntries(photoIds.map((photoId) => [photoId, { analysis: late }]))
  let moved = 0
  for (const layout of layouts.filter(({ kind }) => kind === 'spread')) {
    const apply = (book: Book) =>
      applyCommands(book, applyLayout(book, id, layout, { photoIds }).commands)
    const [early, right] = [
      apply(start),
      cropsIn(apply(changePhotosQuietly(startHistory(start), known).book)),
    ]
    const arrived = cropsIn(changePhotosQuietly(startHistory(early), known).book)
    expect(arrived).toHaveLength(right.length)
    for (const [index, crop] of arrived.entries()) {
      expect(crop.x).toBeCloseTo(right[index]!.x, 5)
      expect(crop.y).toBeCloseTo(right[index]!.y, 5)
      expect(crop.zoom).toBeCloseTo(right[index]!.zoom, 5)
    }
    if (JSON.stringify(arrived) !== JSON.stringify(cropsIn(early))) moved++
  }
  expect(moved).toBeGreaterThan(3)
})
