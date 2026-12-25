import type { Box, PhotoAnalysis, Point, Tones } from '@photobook/core'
import sharp from 'sharp'
import { type Finder, findFaces } from './faces.ts'

type Gray = { width: number; height: number; data: Uint8Array }

const longestSide = 512
const tile = 48
const reach = 3
const smallestStep = 3
const fewestEdges = 0.02
const moved = { from: 0.3, to: 0.45, cost: 0.4 }
const smallestFace = 36
const softSkin = 0.05
const hashSide = 32
const hashKept = 8
const toneSide = 200
const toneEnds = 0.005
const plainest = 28
const fewestPlain = 0.05
const darkest = 40
const lightest = 235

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

function crispness({ width, height, data }: Gray): number | null {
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
  if (!values.length) return null
  const best = values.slice(0, Math.ceil(values.length / 5))
  return best.reduce((sum, value) => sum + value, 0) / best.length
}

function lopsided({ width, height }: Gray, values: Uint8Array | Int16Array): number {
  let [across, down, both] = [0, 0, 0]
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const at = y * width + x
      const right = (values[at + 1] ?? 0) - (values[at - 1] ?? 0)
      const below = (values[at + width] ?? 0) - (values[at - width] ?? 0)
      if (right * right + below * below < (2 * smallestStep) ** 2) continue
      across += right * right
      down += below * below
      both += right * below
    }
  }
  return across + down ? Math.hypot(across - down, 2 * both) / (across + down) : 0
}

function cut({ width, height, data }: Gray, face: Box): Gray {
  const [left, top] = [Math.floor(face.x * width), Math.floor(face.y * height)]
  const across = Math.min(width - left, Math.ceil(face.width * width))
  const down = Math.min(height - top, Math.ceil(face.height * height))
  const rows = Array.from({ length: down }, (_, row) => {
    const from = (top + row) * width + left
    return data.subarray(from, from + across)
  })
  return { width: across, height: down, data: Buffer.concat(rows) }
}

function faceCrispness(gray: Gray, faces: Box[]): number | null {
  const sizes = faces.map((face) => face.width * gray.width)
  const least = Math.max(smallestFace, Math.max(...sizes) / 2)
  const values = faces.flatMap((face, index) =>
    (sizes[index] ?? 0) < least ? [] : (crispness(cut(gray, face)) ?? []),
  )
  return values.length ? Math.min(1, Math.max(...values) + softSkin) : null
}

function sharpnessOf(gray: Gray, faces: Box[]): number {
  const { width, data } = gray
  const detail = new Int16Array(data.length)
  for (let at = width; at < data.length - width; at++) {
    const [left = 0, own = 0, right = 0] = [data[at - 1], data[at], data[at + 1]]
    detail[at] = 4 * own - left - right - (data[at - width] ?? 0) - (data[at + width] ?? 0)
  }
  const movement = Math.min(lopsided(gray, data), lopsided(gray, detail))
  const { from, to, cost } = moved
  const crisp = faceCrispness(gray, faces) ?? crispness(gray) ?? 0.5
  return crisp * (1 - cost * Math.min(1, Math.max(0, (movement - from) / (to - from))))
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

function detailOf({ width, height, data }: Gray): Point {
  const columns = Math.ceil(width / tile)
  const energy = Array.from({ length: columns * Math.ceil(height / tile) }, () => 0)
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const at = y * width + x
      const [here, right, below] = [data[at] ?? 0, data[at + 1] ?? 0, data[at + width] ?? 0]
      const own = Math.floor(y / tile) * columns + Math.floor(x / tile)
      energy[own] = (energy[own] ?? 0) + Math.abs(right - here) + Math.abs(below - here)
    }
  }
  const usual = energy.reduce((sum, value) => sum + value, 0) / energy.length
  let [x, y, total] = [0, 0, 0]
  for (const [index, value] of energy.entries()) {
    const weight = Math.max(0, value - usual)
    x += weight * Math.min(width, ((index % columns) + 0.5) * tile)
    y += weight * Math.min(height, (Math.floor(index / columns) + 0.5) * tile)
    total += weight
  }
  return total ? { x: x / total / width, y: y / total / height } : { x: 0.5, y: 0.5 }
}

async function tonesOf(bytes: Uint8Array): Promise<Tones> {
  const data = await sharp(bytes)
    .flatten({ background: '#fff' })
    .toColourspace('srgb')
    .resize(toneSide, toneSide, { fit: 'inside' })
    .raw()
    .toBuffer()
  const counts = Array.from({ length: 256 }, () => 0)
  const plain = { count: 0, red: 0, green: 0, blue: 0 }
  for (let at = 0; at < data.length; at += 3) {
    const [red = 0, green = 0, blue = 0] = data.subarray(at, at + 3)
    const gray = Math.round(0.299 * red + 0.587 * green + 0.114 * blue)
    counts[gray] = (counts[gray] ?? 0) + 1
    const isPlain = Math.max(red, green, blue) - Math.min(red, green, blue) <= plainest
    if (!isPlain || gray < darkest || gray > lightest) continue
    plain.count++
    plain.red += red
    plain.green += green
    plain.blue += blue
  }
  const pixels = data.length / 3
  const levelAt = (share: number) => {
    let left = pixels * share
    return Math.max(
      0,
      counts.findIndex((count) => (left -= count) < 0),
    )
  }
  const hasPlain = plain.count >= pixels * fewestPlain
  return {
    low: levelAt(toneEnds),
    high: levelAt(1 - toneEnds),
    middle: levelAt(0.5),
    red: hasPlain ? plain.red / plain.green : 1,
    blue: hasPlain ? plain.blue / plain.green : 1,
  }
}

export async function analysePicture(
  bytes: Uint8Array,
  finder: Finder | null = null,
): Promise<PhotoAnalysis> {
  const gray = await grayOf(bytes, longestSide, longestSide, 'inside')
  const faces = finder ? await findFaces(bytes, finder).catch(() => []) : []
  const small = await grayOf(bytes, hashSide, hashSide, 'fill')
  const brightness = small.data.reduce((sum, value) => sum + value, 0) / small.data.length / 255
  return {
    sharpness: sharpnessOf(gray, faces),
    brightness,
    lookalike: lookalikeOf(small),
    faces,
    detail: detailOf(gray),
    tones: await tonesOf(bytes),
  }
}
