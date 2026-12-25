import { expect, test } from 'vitest'
import { crisp, fitView, fullSize, rulerMarks, toScreen, toSpread, zoomAt } from '../src/index.ts'
import { randomFrom } from './random-edits.ts'

test('zooming keeps the point under the pointer still, from 10 to 800%', () => {
  const random = randomFrom(4)
  let view = { scale: fullSize, x: 30, y: 40 }
  for (let round = 0; round < 500; round += 1) {
    const at = { x: random() * 900, y: random() * 600 }
    const before = toSpread(view, at)
    view = zoomAt(view, at, view.scale * (0.2 + random() * 3))
    expect(view.scale / fullSize).toBeGreaterThanOrEqual(0.1)
    expect(view.scale / fullSize).toBeLessThanOrEqual(8)
    const after = toScreen(view, before)
    expect(after.x).toBeCloseTo(at.x)
    expect(after.y).toBeCloseTo(at.y)
  }
})

test('fitting centers the box inside the margin', () => {
  const box = { x: -100, y: 0, width: 200, height: 100 }
  const view = fitView(box, { width: 500, height: 500 }, 50)
  expect(view.scale).toBe(2)
  expect(toScreen(view, { x: 0, y: 50 })).toEqual({ x: 250, y: 250 })
})

test('a crisp line is never more than half a pixel away', () => {
  const random = randomFrom(5)
  for (const ratio of [1, 1.25, 1.5, 2, 3]) {
    for (let round = 0; round < 200; round += 1) {
      const at = random() * 1000 - 200
      expect(Math.abs(crisp(at, ratio) - at)).toBeLessThanOrEqual(0.5 / ratio + 1e-9)
    }
  }
})

test('ruler labels never crowd', () => {
  for (const scale of [0.1, 0.5, 1, 4, 8]) {
    const labels = rulerMarks(-100, 900, 72, scale * fullSize).filter(({ label }) => label !== null)
    const gaps = labels.slice(1).map(({ at }, index) => (at - labels[index]!.at) * scale * fullSize)
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(48)
    expect(labels.some(({ label, at }) => label === '0' && at === 0)).toBe(true)
  }
})
