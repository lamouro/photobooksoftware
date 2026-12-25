import { expect, test } from 'vitest'
import {
  applyCommands,
  type Box,
  countLostFaces,
  dropPhotos,
  fillWith,
  foldIn,
  hasFaceAtFold,
  isBook,
  keepFaces,
  type Photo,
  type PhotoFrame,
  plainCrop,
  plainLook,
  smartCrop,
  spreadObjects,
  swapPhotos,
} from '../src/index.ts'
import { isPhoto } from '../src/valid.ts'
import { bookWith, middle, photos } from './book-with-frames.ts'
import { photoFrame, photoRecord } from './sample-book.ts'

const [first, second] = photos as [Photo, Photo]
const face = (x: number, y: number, width = 0.1, height = width): Box => ({ x, y, width, height })
const withFaces = (faces: Box[], photo = first, more: Partial<Photo> = {}): Photo => ({
  ...photo,
  ...more,
  analysis: { sharpness: 1, brightness: 0.5, lookalike: '', faces },
})
const wide = { ...first, width: 4000, height: 2000 }
const square = { width: 100, height: 100 }

test('a face keeps 5% of the frame between itself and the edge', () => {
  const photo = withFaces([face(0.05, 0.4), face(0.45, 0.4, 0.02)], wide)
  const { x } = smartCrop(photo, square)
  const [left, right] = [x - 0.25, x + 0.25]
  expect(left).toBeLessThanOrEqual(0.05 - 0.025 + 1e-9)
  expect(right).toBeGreaterThanOrEqual(0.47 + 0.025 - 1e-9)
  expect(countLostFaces(photo, square, smartCrop(photo, square))).toBe(0)
})

test('a face that only just fits is still whole, and a crop never leaves the photo', () => {
  const tight = withFaces([face(0.3, 0.1, 0.5)], wide)
  expect(countLostFaces(tight, square, smartCrop(tight, square))).toBe(0)
  const corner = withFaces([face(0.9, 0.4)], wide)
  expect(smartCrop(corner, square).x).toBeCloseTo(0.75)
})

test('when not all faces fit, the largest number of them stays', () => {
  const photo = withFaces([face(0, 0.4), face(0.7, 0.4), face(0.88, 0.4)], wide)
  expect(countLostFaces(photo, square, smartCrop(photo, square))).toBe(1)
})

test('without faces the crop goes to the detail, and without analysis to the middle', () => {
  const detailed = withFaces([], wide)
  detailed.analysis!.detail = { x: 0.7, y: 0.2 }
  expect(smartCrop(detailed, square)).toEqual({ ...plainCrop, x: 0.7 })
  expect(smartCrop({ ...wide, analysis: null }, square)).toEqual(plainCrop)
})

test('faces stay out of the fold when the photo can move', () => {
  const photo = withFaces([face(0.45, 0.3)], wide)
  const fold = foldIn(bookWith([]), { x: -150, width: 300 })!
  expect(fold).toEqual({ x: 132, width: 36 })
  const frame = { width: 300, height: 200 }
  expect(countLostFaces(photo, frame, plainCrop, fold)).toBe(1)
  expect(countLostFaces(photo, frame, smartCrop(photo, frame, fold), fold)).toBe(0)
  const flipped = keepFaces(photo, frame, { ...plainCrop, flipX: true }, fold)
  expect(countLostFaces(photo, frame, flipped, fold)).toBe(0)
  expect(foldIn(bookWith([]), { x: 0, width: 300 })).toBeNull()
})

test('a person’s own crop only changes when it would lose a face', () => {
  const photo = withFaces([face(0.1, 0.4)], wide)
  const own = { ...plainCrop, x: 0.3, y: 0.4, zoom: 1.2 }
  expect(keepFaces(photo, square, own)).toBe(own)
  for (const quarterTurns of [0, 1, 2, 3] as const) {
    const lost = { ...plainCrop, x: 0.8, y: 0.8, zoom: 2, quarterTurns }
    const moved = keepFaces(photo, square, lost)
    expect(countLostFaces(photo, square, lost)).toBe(1)
    expect(moved).toMatchObject({ zoom: 2, quarterTurns })
    expect(countLostFaces(photo, square, moved)).toBe(0)
  }
  const whole = { ...plainCrop, fit: 'whole' as const, zoom: 2, x: 1 }
  expect(keepFaces(photo, square, whole)).toBe(whole)
})

test('dropping, swapping and filling keep faces and the enhance strength with the photo', () => {
  const one = withFaces([face(0, 0.4)], wide, { enhance: 0.7 })
  const two = withFaces([face(0.45, 0, 0.1)], second)
  const look = { ...plainLook, filter: 'mono' as const }
  const a = photoFrame(first.id, { x: 0, y: 0, width: 300, height: 100, look })
  const b = photoFrame(second.id, { x: 0, y: 200, width: 100, height: 100 })
  const book = applyCommands(bookWith([a, b]), [{ type: 'putPhotos', photos: [one, two] }])
  const spread = middle(book)
  const framesOf = (next: typeof book) => next.pages[1]!.objects as PhotoFrame[]
  const kept = (next: typeof book) =>
    framesOf(next).every(
      (frame) => countLostFaces(next.photos[frame.photoId!]!, frame, frame.crop) === 0,
    )
  expect(kept(book)).toBe(false)
  const dropped = applyCommands(
    book,
    dropPhotos(book, spread, [first.id], { x: -550, y: 50 }, a.id).commands,
  )
  expect(framesOf(dropped)[0]).toMatchObject({ look: { filter: 'mono', enhance: 0.7 } })
  const swapped = applyCommands(dropped, swapPhotos(dropped, middle(dropped), a.id, b.id))
  expect(kept(swapped)).toBe(true)
  expect(framesOf(swapped).map((frame) => frame.look)).toEqual([
    look,
    { ...plainLook, enhance: 0.7 },
  ])
  const filled = applyCommands(swapped, fillWith(swapped, middle(swapped), b.id, 'page'))
  expect(kept(filled)).toBe(true)
  expect(isBook(filled)).toBe(true)
})

test('filling a spread moves a face out of the fold', () => {
  const photo = withFaces([face(0.46, 0.4, 0.08)], first, { width: 6000, height: 2000 })
  const start = bookWith([photoFrame(photo.id)])
  const book = applyCommands(start, [{ type: 'putPhotos', photos: [photo] }])
  const id = book.pages[1]!.objects[0]!.id
  const next = applyCommands(book, fillWith(book, middle(book), id, 'spread'))
  const [placed] = spreadObjects(next, middle(next))
  expect(hasFaceAtFold(next, middle(next), placed!.object as PhotoFrame)).toBe(false)
})

test('the new values of a photo are checked when a book is read', () => {
  const tones = { low: 0, high: 255, middle: 120, red: 1, blue: 1 }
  const photo = photoRecord('c'.repeat(64), { enhance: 0.7 })
  const analysis = { sharpness: 1, brightness: 1, lookalike: '', faces: [] }
  expect(isPhoto({ ...photo, analysis: { ...analysis, detail: { x: 0, y: 1 }, tones } })).toBe(true)
  expect(isPhoto({ ...photo, enhance: 1.1 })).toBe(false)
  expect(isPhoto({ ...photo, analysis: { ...analysis, tones: { ...tones, low: -1 } } })).toBe(false)
})
