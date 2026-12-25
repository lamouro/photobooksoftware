import { expect, test } from 'vitest'
import {
  apply,
  type Crop,
  flipCrop,
  invert,
  panCrop,
  placePhoto,
  plainCrop,
  printQuality,
  straightenCrop,
  turnCrop,
  zoomCrop,
} from '../src/index.ts'
import { randomFrom } from './random-edits.ts'

type Size = { width: number; height: number }

function uncovered(photo: Size, frame: Size, crop: Crop): number {
  const back = invert(placePhoto(photo, frame, crop).picture)
  const outside = [0, frame.width].flatMap((x) =>
    [0, frame.height].flatMap((y) => {
      const point = apply(back, { x, y })
      return [-point.x, point.x - 1, -point.y, point.y - 1]
    }),
  )
  return Math.max(...outside)
}

const seenAt = (photo: Size, frame: Size, crop: Crop, x: number, y: number) =>
  apply(invert(placePhoto(photo, frame, crop).picture), { x: x * frame.width, y: y * frame.height })

test('no crop ever shows an uncovered corner', () => {
  const random = randomFrom(20)
  const between = (low: number, high: number) => low + random() * (high - low)
  for (let round = 0; round < 400; round += 1) {
    const photo = { width: between(50, 9000), height: between(50, 9000) }
    let frame = { width: between(4, 1700), height: between(4, 900) }
    let crop: Crop = { ...plainCrop, x: random(), y: random(), zoom: between(1, 4) }
    for (let step = 0; step < 25; step += 1) {
      const edits: (() => Crop)[] = [
        () => panCrop(photo, frame, crop, { x: between(-900, 900), y: between(-900, 900) }),
        () => zoomCrop(photo, frame, crop, between(0, 6)),
        () => straightenCrop(photo, frame, crop, between(-180, 180)),
        () => turnCrop(crop, random() < 0.5 ? 1 : -1),
        () => flipCrop(crop, random() < 0.5 ? 'across' : 'down'),
        () => {
          frame = { width: between(4, 1700), height: between(4, 900) }
          return crop
        },
      ]
      crop = edits[Math.floor(random() * edits.length)]!()
      expect(uncovered(photo, frame, crop)).toBeLessThan(1e-9)
      expect(crop.zoom).toBeGreaterThanOrEqual(1)
      expect(crop.zoom).toBeLessThanOrEqual(4)
    }
  }
})

test('dragging moves the photo with the pointer, whatever its turns and flips', () => {
  const photo = { width: 4000, height: 3000 }
  const frame = { width: 200, height: 200 }
  for (const quarterTurns of [0, 1, 2, 3] as const) {
    for (const flipX of [false, true]) {
      for (const angle of [0, 17]) {
        const crop = { ...plainCrop, zoom: 3, quarterTurns, flipX, angle }
        const before = seenAt(photo, frame, crop, 0.5, 0.5)
        const after = seenAt(
          photo,
          frame,
          panCrop(photo, frame, crop, { x: 20, y: -10 }),
          0.6,
          0.45,
        )
        expect(after.x).toBeCloseTo(before.x)
        expect(after.y).toBeCloseTo(before.y)
      }
    }
  }
})

test('a drag past the edge does not have to be undone before moving back', () => {
  const photo = { width: 4000, height: 3000 }
  const frame = { width: 200, height: 200 }
  const far = panCrop(photo, frame, plainCrop, { x: 5000, y: 0 })
  const back = panCrop(photo, frame, far, { x: -10, y: 0 })
  expect(placePhoto(photo, frame, back).x).toBeGreaterThan(placePhoto(photo, frame, far).x)
})

test('a quarter turn turns what is seen clockwise and a flip mirrors it', () => {
  const photo = { width: 3000, height: 3000 }
  const frame = { width: 100, height: 100 }
  for (const start of [
    plainCrop,
    { ...plainCrop, flipX: true },
    { ...plainCrop, flipY: true, angle: 12 },
  ]) {
    const crop = { ...start, zoom: 2 }
    const point = seenAt(photo, frame, crop, 0.5, 0.1)
    const turned = seenAt(photo, frame, turnCrop(crop, 1), 0.9, 0.5)
    expect(turned.x).toBeCloseTo(point.x)
    expect(turned.y).toBeCloseTo(point.y)
    const corner = seenAt(photo, frame, crop, 0.2, 0.3)
    const across = seenAt(photo, frame, flipCrop(crop, 'across'), 0.8, 0.3)
    expect(across.x).toBeCloseTo(corner.x)
    expect(across.y).toBeCloseTo(corner.y)
    const down = seenAt(photo, frame, flipCrop(crop, 'down'), 0.2, 0.7)
    expect(down.x).toBeCloseTo(corner.x)
    expect(down.y).toBeCloseTo(corner.y)
  }
})

test('the whole photo fits when that is chosen', () => {
  const photo = { width: 4000, height: 1000 }
  const frame = { width: 200, height: 200 }
  const { scale } = placePhoto(photo, frame, { ...plainCrop, fit: 'whole' })
  expect([photo.width * scale, photo.height * scale]).toEqual([200, 50])
})

test('print quality changes at 150 and 200 dots per inch', () => {
  const frame = { width: 72, height: 72 }
  const level = (pixels: number, zoom = 1) =>
    printQuality({ width: pixels, height: pixels }, frame, { ...plainCrop, zoom }).level
  expect([149, 150, 199, 200].map((pixels) => level(pixels))).toEqual([
    'poor',
    'fair',
    'fair',
    'good',
  ])
  expect(level(400, 2)).toBe('good')
  expect(level(400, 4)).toBe('poor')
})
