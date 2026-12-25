import { expect, test } from 'vitest'
import { toStandardRange } from '../src/standard-range.ts'

function convert(codes: number[], primaries: number, transfer: number): number[] {
  const target = new Uint8Array(codes.length)
  toStandardRange(Uint16Array.from(codes), target, 10, { primaries, transfer })
  return [...target]
}
const gray = (code: number, transfer: number) => convert([code, code, code], 9, transfer)

test.each([16, 18])('transfer %i keeps grays gray, in order, and inside the range', (transfer) => {
  const steps = Array.from({ length: 1024 }, (_, code) => gray(code, transfer))
  for (const [r = 0, g = 0, b = 0] of steps) {
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1)
  }
  const greens = steps.map(([, g = 0]) => g)
  expect(greens).toEqual(greens.toSorted((a, b) => a - b))
  expect(greens[0]).toBe(0)
  expect(greens.at(-1)).toBeGreaterThanOrEqual(254)
})

test('paper white in an HDR photo lands near white, not at gray', () => {
  expect(gray(594, 16)[1]).toBeGreaterThan(230)
  expect(gray(594, 16)[1]).toBeLessThan(250)
  expect(gray(767, 18)[1]).toBeGreaterThan(230)
  expect(gray(767, 18)[1]).toBeLessThan(250)
})

test('a 20 nit gray in an HDR photo keeps its brightness', () => {
  const srgb = 255 * (1.055 * (20 / 203) ** (1 / 2.4) - 0.055)
  expect(Math.abs((gray(365, 16)[1] ?? 0) - srgb)).toBeLessThanOrEqual(2)
})

test('wide primaries without HDR change color but not gray', () => {
  expect(convert([512, 512, 512], 12, 13)).toEqual([128, 128, 128])
  const [r = 0, g = 0, b = 0] = convert([600, 300, 300], 12, 13)
  expect(r).toBeGreaterThan(150)
  expect(g).toBeLessThan(75)
  expect(b).toBeLessThan(76)
})
