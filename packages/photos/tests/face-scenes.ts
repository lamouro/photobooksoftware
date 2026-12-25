import { fileURLToPath } from 'node:url'
import type { Box } from '@photobook/core'
import sharp from 'sharp'
import { randomFrom, sharpScene } from './labeled-scenes.ts'

const portrait = fileURLToPath(new URL('../samples/portrait.jpg', import.meta.url))
const sizes = [
  [1200, 900],
  [1200, 800],
  [900, 1200],
  [800, 1200],
  [1280, 720],
  [1000, 1000],
] as const
const faceIn = { x: 0.26, y: 0.27, width: 0.42, height: 0.4 }

export type FaceScene = { bytes: Buffer; width: number; height: number; people: Box[] }

export async function faceScene(seed: number): Promise<FaceScene> {
  const random = randomFrom(seed + 900)
  const [width, height] = sizes[seed % sizes.length]!
  const count = 1 + (seed % 4)
  const middle = 0.3 + random() * 0.4
  const placed: Box[] = []
  for (let tries = 0; placed.length < count && tries < 200; tries++) {
    const side = Math.round(height * (0.2 + random() * 0.2))
    const across = middle + (random() - 0.5) * 0.5
    const x = Math.round(Math.min(width - side, Math.max(0, across * width - side / 2)))
    const y = Math.round(random() * (height - side))
    const isFree = placed.every(
      (other) =>
        x + side < other.x ||
        other.x + other.width < x ||
        y + side < other.y ||
        other.y + other.height < y,
    )
    if (isFree) placed.push({ x, y, width: side, height: side })
  }
  const people = await Promise.all(
    placed.map(async ({ x, y, width: side }) => ({
      left: x,
      top: y,
      input: await sharp(portrait)
        .resize(side, side)
        .modulate({ brightness: 0.75 + random() * 0.45, saturation: 0.5 + random() * 0.7 })
        .toBuffer(),
    })),
  )
  const bytes = await sharp(await sharpScene(seed))
    .resize(width, height, { fit: 'cover' })
    .blur(3)
    .composite(people)
    .jpeg({ quality: 85 })
    .toBuffer()
  return {
    bytes,
    width,
    height,
    people: placed.map(({ x, y, width: side }) => ({
      x: (x + side * faceIn.x) / width,
      y: (y + side * faceIn.y) / height,
      width: (side * faceIn.width) / width,
      height: (side * faceIn.height) / height,
    })),
  }
}
