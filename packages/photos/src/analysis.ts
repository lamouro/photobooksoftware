import type { PhotoAnalysis } from '@photobook/core'
import sharp from 'sharp'

type Gray = { width: number; height: number; data: Uint8Array }

const longestSide = 512
const tile = 48
const reach = 3
const smallestStep = 3
const fewestEdges = 0.02
const moved = { from: 0.3, to: 0.45, cost: 0.4 }
const hashSide = 32
const hashKept = 8

const grayOf = async (bytes: Uint8Array, width: number, height: number, fit: 'inside' | 'fill') => {
  const { data, info } = await sharp(bytes)
    .flatten({ background: '#fff' })
    .grayscale()
    .resize(width, height, { fit, withoutEnlargement: fit === 'inside' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { width: info.width, height: info.height, data } satisfies Gray
}

type Way = { kept: number; total: number; edges: number }

const noWay = (): Way => ({ kept: 0, total: 0, edges: 0 })

function crispness({ width, height, data }: Gray): number {
  const columns = Math.ceil(width / tile)
  const tiles = Array.from({ length: columns * Math.ceil(height / tile) }, () => [noWay(), noWay()])
  const span = 2 * reach + 1
  for (let y = reach; y < height - reach - 1; y++) {
    for (let x = reach; x < width - reach - 1; x++) {
      const at = y * width + x
      const own = tiles[Math.floor(y / tile) * columns + Math.floor(x / tile)] ?? []
      for (const [index, way] of own.entries()) {
        const step = index ? width : 1
        const change = Math.abs((data[at + step] ?? 0) - (data[at] ?? 0))
        if (change < smallestStep) continue
        const around = (data[at + (reach + 1) * step] ?? 0) - (data[at - reach * step] ?? 0)
        way.kept += Math.max(0, change - Math.abs(around) / span)
        way.total += change
        way.edges++
      }
    }
  }
  const values = tiles
    .map((ways) => ways.filter(({ edges }) => edges >= tile * tile * fewestEdges))
    .filter((ways) => ways.length)
    .map((ways) => Math.min(...ways.map(({ kept, total }) => kept / total)))
    .toSorted((a, b) => b - a)
  if (!values.length) return 0.5
  const best = values.slice(0, Math.ceil(values.length / 5))
  return best.reduce((sum, value) => sum + value, 0) / best.length
}

function lopsided({ width, height }: Gray, valueAt: (at: number) => number): number {
  let [across, down, both] = [0, 0, 0]
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const at = y * width + x
      const right = valueAt(at + 1) - valueAt(at - 1)
      const below = valueAt(at + width) - valueAt(at - width)
      if (Math.hypot(right, below) < 2 * smallestStep) continue
      across += right * right
      down += below * below
      both += right * below
    }
  }
  return across + down ? Math.hypot(across - down, 2 * both) / (across + down) : 0
}

function sharpnessOf(gray: Gray): number {
  const { width, data } = gray
  const tone = (at: number) => data[at] ?? 0
  const detail = (at: number) =>
    4 * tone(at) - tone(at - 1) - tone(at + 1) - tone(at - width) - tone(at + width)
  const movement = Math.min(lopsided(gray, tone), lopsided(gray, detail))
  const { from, to, cost } = moved
  return crispness(gray) * (1 - cost * Math.min(1, Math.max(0, (movement - from) / (to - from))))
}

const waves = Array.from({ length: hashKept }, (_, wave) =>
  Array.from({ length: hashSide }, (_unused, at) =>
    Math.cos(((2 * at + 1) * wave * Math.PI) / (2 * hashSide)),
  ),
)

function lookalikeOf({ data }: Gray): string {
  const strengths = waves.flatMap((down) =>
    waves.map((across) =>
      down.reduce(
        (sum, y, row) =>
          sum +
          y *
            across.reduce((line, x, column) => line + x * (data[row * hashSide + column] ?? 0), 0),
        0,
      ),
    ),
  )
  const middle = strengths.slice(1).toSorted((a, b) => a - b)[31] ?? 0
  const bits = strengths.map((value, index) => (index && value > middle ? 1 : 0)).join('')
  return BigInt(`0b${bits}`).toString(16).padStart(16, '0')
}

export async function analysePicture(bytes: Uint8Array): Promise<Omit<PhotoAnalysis, 'faces'>> {
  const gray = await grayOf(bytes, longestSide, longestSide, 'inside')
  const small = await grayOf(bytes, hashSide, hashSide, 'fill')
  const brightness = small.data.reduce((sum, value) => sum + value, 0) / small.data.length / 255
  return { sharpness: sharpnessOf(gray), brightness, lookalike: lookalikeOf(small) }
}
