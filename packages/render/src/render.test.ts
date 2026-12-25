import type { Crop, Look } from '@photobook/core'
import { expect, test } from 'vitest'
import {
  applyLook,
  type Matrix,
  multiply,
  placePhoto,
  shadowPicture,
  type ShadowItem,
  toRgb,
} from './index.ts'

const crop: Crop = {
  x: 0.5,
  y: 0.5,
  zoom: 1,
  angle: 0,
  quarterTurns: 0,
  flipX: false,
  flipY: false,
  fit: 'cover',
}
const look: Look = {
  filter: 'none',
  brightness: 0,
  contrast: 0,
  warmth: 0,
  saturation: 0,
  enhance: 0,
}
const apply = ([a, b, c, d, e, f]: Matrix, x: number, y: number) => [
  a * x + c * y + e,
  b * x + d * y + f,
]
const inPhoto = ([a, b, c, d, e, f]: Matrix, x: number, y: number) => {
  const size = a * d - b * c
  return [(d * (x - e) - c * (y - f)) / size, (a * (y - f) - b * (x - e)) / size]
}

test('a covering photo never leaves a corner of its frame empty', () => {
  for (const [width, height] of [
    [400, 300],
    [300, 900],
  ] as const) {
    for (const angle of [-45, -7, 0, 3, 30, 90, 170]) {
      for (const quarterTurns of [0, 1, 2, 3] as const) {
        for (const [x, y] of [
          [0, 0],
          [1, 0.2],
          [0.5, 1],
        ] as const) {
          for (const zoom of [0.2, 1, 2.5]) {
            const flipX = zoom === 1
            const { picture } = placePhoto(
              { width, height },
              { width: 160, height: 90 },
              { ...crop, x, y, zoom, angle, quarterTurns, flipX },
            )
            for (const [left, top] of [
              [0, 0],
              [160, 0],
              [0, 90],
              [160, 90],
            ] as const) {
              for (const part of inPhoto(picture, left, top)) {
                expect(part).toBeGreaterThanOrEqual(-1e-9)
                expect(part).toBeLessThanOrEqual(1 + 1e-9)
              }
            }
          }
        }
      }
    }
  }
})

test('crop turns clockwise, flips what is seen and centers the chosen point', () => {
  const photo = { width: 200, height: 100 }
  const frame = { width: 100, height: 100 }
  const place = (change: Partial<Crop>) => placePhoto(photo, frame, { ...crop, ...change })
  expect(place({}).picture).toEqual([200, 0, 0, 100, -50, 0])
  expect(place({ x: 0 })).toMatchObject({ x: 0.25, picture: [200, 0, 0, 100, 0, 0] })
  const turned = place({ quarterTurns: 1 }).picture
  expect(apply(turned, 0, 0).map(Math.round)).toEqual([100, -50])
  expect(apply(place({ flipX: true }).picture, 0, 0)).toEqual([150, 0])
  const whole = place({ fit: 'whole', x: 0 })
  expect(whole.picture).toEqual([100, 0, 0, 50, 0, 25])
})

test('matrices apply from right to left', () => {
  const shifted = multiply([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 5, 0])
  expect(apply(shifted, 0, 0)).toEqual([10, 0])
})

const changed = (change: Partial<Look>) => {
  const pixels = Uint8Array.from([200, 100, 50, 7])
  applyLook(pixels, 4, { ...look, ...change })
  return [...pixels]
}

test('looks change pixels, and a plain look changes nothing', () => {
  expect(changed({})).toEqual([200, 100, 50, 7])
  const [red, green, blue, alpha] = changed({ filter: 'mono' })
  expect([green, blue, alpha]).toEqual([red, red, 7])
  expect(changed({ brightness: 1 })).toEqual([255, 150, 75, 7])
  expect(changed({ warmth: 1 })).toEqual([224, 100, 26, 7])
  expect(changed({ saturation: -1 }).slice(0, 3)).toEqual([124, 124, 124])
})

test('a shadow picture is soft, offset and as strong as asked', () => {
  const item: ShadowItem = {
    kind: 'shadow',
    objectId: 'a',
    matrix: [1, 0, 0, 1, 100, 50],
    path: [['M', 0, 0], ['L', 60, 0], ['L', 60, 40], ['L', 0, 40], ['Z']],
    spread: 4,
    dx: 0,
    dy: 3,
    opacity: 0.5,
  }
  const { x, y, columns, rows, alpha } = shadowPicture(item, 2)
  expect([x, y, columns, rows]).toEqual([88, 41, 168, 128])
  const at = (left: number, top: number) =>
    alpha[Math.round((top - y) * 2) * columns + Math.round((left - x) * 2)] ?? 0
  expect(at(130, 73)).toBe(128)
  expect(Math.abs(at(100, 73) - 64)).toBeLessThan(5)
  expect(at(88, 41)).toBe(0)
})

test('ink colors are shown in RGB', () => {
  expect(toRgb({ space: 'cmyk', c: 0, m: 0, y: 0, k: 100 })).toEqual([0, 0, 0])
  expect(toRgb({ space: 'cmyk', c: 100, m: 0, y: 0, k: 0 })).toEqual([0, 255, 255])
  expect(toRgb({ space: 'rgb', r: 1, g: 2, b: 3 })).toEqual([1, 2, 3])
})
