import type { Sharp } from 'sharp'
import { expect } from 'vitest'

export type Pixels = { width: number; height: number; data: Uint8Array }

export async function pixelsOf(picture: Sharp): Promise<Pixels> {
  const { data, info } = await picture
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { width: info.width, height: info.height, data }
}

export function expectSame(got: Pixels, want: Pixels, most: number, average: number): void {
  expect([got.width, got.height]).toEqual([want.width, want.height])
  expect(got.data.length).toBe(want.data.length)
  let largest = 0
  let sum = 0
  want.data.forEach((value, index) => {
    const difference = Math.abs(value - (got.data[index] ?? 0))
    largest = Math.max(largest, difference)
    sum += difference
  })
  expect(largest).toBeLessThanOrEqual(most)
  expect(sum / want.data.length).toBeLessThanOrEqual(average)
}
