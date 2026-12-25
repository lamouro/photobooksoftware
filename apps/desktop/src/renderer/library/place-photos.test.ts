import { expect, test } from 'vitest'
import { placePhotos } from './place-photos.ts'

const wide = { width: 900, height: 600 }
const tall = { width: 600, height: 900 }

test('photos stand in one row at their own shape', () => {
  expect(placePhotos([wide, tall, wide], 80, Infinity)).toEqual([
    { x: 0, y: 0, width: 120, height: 80 },
    { x: 128, y: 0, width: 53, height: 80 },
    { x: 189, y: 0, width: 120, height: 80 },
  ])
})

test('a photo that no longer fits starts a new row', () => {
  const places = placePhotos([wide, wide, wide], 80, 248)
  expect(places.map(({ x, y }) => [x, y])).toEqual([
    [0, 0],
    [128, 0],
    [0, 88],
  ])
  expect(placePhotos([wide], 80, 10)).toEqual([{ x: 0, y: 0, width: 120, height: 80 }])
})

test('very wide and very tall photos stay a size that can be clicked', () => {
  const shapes = [
    { width: 9000, height: 100 },
    { width: 100, height: 9000 },
  ]
  expect(placePhotos(shapes, 80, Infinity).map(({ width }) => width)).toEqual([192, 48])
})
