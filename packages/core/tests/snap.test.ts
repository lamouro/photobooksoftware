import { expect, test } from 'vitest'
import {
  type Box,
  bounds,
  gridBoxes,
  snapMove,
  snapPixels,
  snapPoint,
  snapTargets,
  spreadObjects,
  startingGuides,
} from '../src/index.ts'
import { bookWith, middle } from './book-with-frames.ts'
import { randomFrom } from './random-edits.ts'
import { photoFrame } from './sample-book.ts'

const everything = { guides: true, objects: true, grid: true }
const zooms = [0.1, 0.25, 0.5, 1, 1.5, 2, 4, 8]
const edges = (start: number, size: number) => [start, start + size / 2, start + size]
const sides = (box: Box, axis: 'x' | 'y') =>
  axis === 'x' ? edges(box.x, box.width) : edges(box.y, box.height)

test('the nearest target within 6 screen pixels wins at every zoom', () => {
  const random = randomFrom(7)
  for (const zoom of zooms) {
    const range = snapPixels / (zoom * (96 / 72))
    for (let round = 0; round < 150; round += 1) {
      const frame = () =>
        photoFrame(null, {
          x: random() * 500,
          y: random() * 700,
          width: 20 + random() * 200,
          height: 20 + random() * 200,
          angle: random() < 0.2 ? random() * 90 : 0,
        })
      const moving = frame()
      const book = bookWith([frame(), frame(), moving], [frame()])
      const spread = middle(book)
      const targets = snapTargets(book, spread, [moving.id], everything)
      const outline = bounds(
        spreadObjects(book, spread).find(({ object }) => object.id === moving.id)!.object,
      )
      const snapped = snapMove(outline, targets, range)
      for (const axis of ['x', 'y'] as const) {
        const distances = targets[axis].flatMap(({ at }) =>
          sides(outline, axis).map((edge) => Math.abs(at - edge)),
        )
        const closest = Math.min(...distances)
        const moved = Math.abs(snapped[axis])
        expect(moved).toBeLessThanOrEqual(range)
        if (closest > range) {
          if (moved) expect(snapped.marks.some(({ kind }) => kind === 'gap')).toBe(true)
          continue
        }
        expect(moved).toBeLessThanOrEqual(closest + 1e-9)
        if (moved < closest - 1e-9) {
          expect(snapped.marks.some((mark) => mark.kind === 'gap' && mark.axis === axis)).toBe(true)
        }
      }
    }
  }
})

test('pages, bleed, safe area, center, fold, guides, grid and objects are all targets', () => {
  const object = photoFrame(null, { x: 100, y: 100, width: 100, height: 60 })
  const plain = bookWith([object])
  const book = {
    ...plain,
    guides: { ...startingGuides, all: [{ axis: 'x' as const, at: 333 }] },
  }
  const xs = (kind: string, from = snapTargets(book, middle(book), [], everything)) =>
    [...new Set(from.x.filter((target) => target.kind === kind).map(({ at }) => at))].toSorted(
      (a, b) => a - b,
    )
  expect(xs('trim')).toEqual([-576, 0, 576])
  expect(xs('bleed')).toEqual([-585, -9, 9, 585].toSorted((a, b) => a - b))
  expect(xs('safe')).toEqual([-558, -18, 18, 558])
  expect(xs('center')).toEqual([-288, 288])
  expect(xs('fold')).toEqual([0])
  expect(xs('guide')).toEqual([-243, 333])
  expect(xs('object')).toEqual([-476, -376])
  expect(xs('middle')).toEqual([-426])
  expect(xs('grid')).toEqual([])
  const grid = { shown: true, columns: 2, rows: 1, gap: 10, margin: 33 }
  const gridded = { ...book, guides: { ...startingGuides, grid } }
  expect(xs('grid', snapTargets(gridded, middle(book), [], everything))).toEqual([
    -543, -293, -283, -33, 33, 283, 293, 543,
  ])
})

const box = (x: number): Box => ({ x, y: 0, width: 50, height: 50 })

test('guides, objects and the grid can each be turned off', () => {
  const object = photoFrame(null)
  const plain = bookWith([object])
  const grid = { ...startingGuides.grid, shown: true }
  const book = { ...plain, guides: { ...startingGuides, grid } }
  const kinds = (change: Partial<typeof everything>) => {
    const { x, boxes } = snapTargets(book, middle(book), [], { ...everything, ...change })
    return [...new Set(x.map(({ kind }) => kind)), boxes.length]
  }
  expect(kinds({ guides: false })).toEqual(['grid', 'object', 'middle', 1])
  expect(kinds({ objects: false })).not.toContain('object')
  expect(kinds({ objects: false }).at(-1)).toBe(0)
  expect(kinds({ grid: false })).not.toContain('grid')
})

test('equal gaps are found between, after and before', () => {
  const targets = { x: [], y: [], boxes: [box(0), box(200)] }
  expect(snapMove(box(97), targets, 6).x).toBe(3)
  const row = { x: [], y: [], boxes: [box(0), box(70)] }
  expect(snapMove(box(143), row, 6).x).toBe(-3)
  expect(snapMove(box(-68), row, 6).x).toBe(-2)
  expect(snapMove(box(143), row, 6).marks).toEqual([
    { kind: 'gap', axis: 'x', at: 25, from: 50, to: 70 },
    { kind: 'gap', axis: 'x', at: 25, from: 120, to: 140 },
  ])
})

test('what it snapped to is shown with the distance', () => {
  const targets = {
    x: [{ at: 10, kind: 'object' as const, box: { x: 10, y: 0, width: 40, height: 40 } }],
    y: [],
    boxes: [],
  }
  const { x, marks } = snapMove({ x: 12, y: 100, width: 30, height: 30 }, targets, 6)
  expect(x).toBe(-2)
  expect(marks).toEqual([
    { kind: 'line', axis: 'x', at: 10, from: 0, to: 130, snappedTo: 'object' },
    { kind: 'gap', axis: 'y', at: 10, from: 40, to: 100 },
  ])
})

test('an edge that is not being resized never snaps', () => {
  const targets = {
    x: [],
    y: [{ at: 3, kind: 'trim' as const, box: { x: 0, y: 0, width: 9, height: 9 } }],
    boxes: [],
  }
  expect(snapPoint({ x: 1, y: null }, targets, 6)).toEqual({ x: 0, y: 0, marks: [] })
  expect(snapPoint({ x: null, y: 1 }, targets, 6)).toMatchObject({ x: 0, y: 2 })
})

test('a grid too narrow for its gaps has no cells', () => {
  const area = { x: 0, y: 0, width: 100, height: 100 }
  expect(gridBoxes(area, { shown: true, columns: 20, rows: 1, gap: 10, margin: 0 })).toEqual([])
})
