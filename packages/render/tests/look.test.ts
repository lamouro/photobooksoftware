import { type Look, plainLook, type Tones } from '@photobook/core'
import { expect, test } from 'vitest'
import { applyLook, changesPixels } from '../src/index.ts'

const good: Tones = { low: 4, high: 250, middle: 118, red: 1.02, blue: 0.99 }
const dark: Tones = { low: 6, high: 150, middle: 40, red: 1, blue: 1 }
const steps = Array.from({ length: 256 }, (_, value) => value)
const ramp = () => Uint8Array.from(steps.flatMap((value) => [value, value, value]))

function changed(tones: Tones, change: Partial<Look>): Uint8Array {
  const pixels = ramp()
  applyLook(pixels, 3, { ...plainLook, ...change, tones }, 256)
  return pixels
}
const grayOf = (pixels: Uint8Array) => steps.map((value) => pixels[value * 3 + 1] ?? 0)
const meanChange = (tones: Tones, enhance: number) =>
  grayOf(changed(tones, { enhance })).reduce(
    (sum, value, index) => sum + Math.abs(value - index),
    0,
  ) / 256

test('strength 0 changes nothing, and neither does a photo that was not analyzed', () => {
  expect(changed(dark, { enhance: 0 })).toEqual(ramp())
  expect(changesPixels({ ...plainLook, enhance: 0, tones: dark })).toBe(false)
  expect(changesPixels({ ...plainLook, enhance: 1 })).toBe(false)
  expect(changesPixels({ ...plainLook, enhance: 0.1, tones: dark })).toBe(true)
  const pixels = ramp()
  applyLook(pixels, 3, { ...plainLook, filter: 'warm', enhance: 1 }, 256)
  const plain = ramp()
  applyLook(plain, 3, { ...plainLook, filter: 'warm' }, 256)
  expect(pixels).toEqual(plain)
})

test('a good photo changes little at full strength and a dark one gets lighter', () => {
  expect(meanChange(good, 1)).toBeLessThan(4)
  const half = grayOf(changed(dark, { enhance: 0.5 }))
  const full = grayOf(changed(dark, { enhance: 1 }))
  expect(full[40]).toBeGreaterThan(60)
  expect(half[40]).toBeGreaterThan(50)
  expect(half[40]).toBeLessThan(full[40]!)
  expect(full[0]).toBe(0)
  expect(full[255]).toBe(255)
  for (const [index, value] of full.entries()) {
    expect(value).toBeGreaterThanOrEqual(full[index - 1] ?? 0)
  }
})

test('every part of Enhance has a limit', () => {
  for (const low of [0, 100, 200, 255]) {
    for (const high of [0, 60, 255]) {
      for (const middle of [0, 128, 255]) {
        for (const ratio of [0, 0.5, 2, 10]) {
          const pixels = changed({ low, high, middle, red: ratio, blue: ratio }, { enhance: 1 })
          for (const [index, value] of pixels.entries()) {
            expect(Math.abs(value - Math.floor(index / 3))).toBeLessThanOrEqual(75)
          }
        }
      }
    }
  }
})

test('a color cast is pulled back, not removed', () => {
  const cast: Tones = { low: 0, high: 255, middle: 128, red: 1.12, blue: 0.85 }
  const [red = 0, green = 0, blue = 0] = changed(cast, { enhance: 1 }).slice(128 * 3)
  expect(green).toBe(128)
  expect(red).toBeLessThan(126)
  expect(red).toBeGreaterThan(116)
  expect(blue).toBeGreaterThan(130)
  expect(blue).toBeLessThan(140)
})

test('Enhance sharpens an edge a little, never past its limit, and leaves fine grain alone', () => {
  const [width, height] = [12, 6]
  const plain: Tones = { low: 0, high: 255, middle: 128, red: 1, blue: 1 }
  const across = (from: number, to: number, enhance = 1) => {
    const pixels = Uint8Array.from({ length: width * height * 3 }, (_, index) =>
      Math.floor(index / 3) % width < width / 2 ? from : to,
    )
    applyLook(pixels, 3, { ...plainLook, enhance, tones: plain }, width)
    return Array.from({ length: width }, (_, x) => pixels[(2 * width + x) * 3] ?? 0)
  }
  const edge = across(100, 160)
  expect(edge.slice(4, 8)).toEqual([100, 94, 166, 160])
  expect(across(100, 160, 0.5).slice(4, 8)).toEqual([100, 97, 163, 160])
  expect(across(20, 230).slice(4, 8)).toEqual([20, 10, 240, 230])
  expect(across(100, 104)).toEqual([...Array(6).fill(100), ...Array(6).fill(104)])
})
