import type { Box } from '@photobook/core'
import { invert } from '@photobook/core'
import { apply } from '../boxes.ts'
import { toRgb } from '../color.ts'
import type { PhotoItem, PrintedItem, TextItem } from '../drawing.ts'
import type { Path } from '../geometry.ts'
import { applyLook, changesPixels } from '../look.ts'

export type Pixels = { width: number; height: number; data: Uint8Array | Uint8ClampedArray }
export type Rgb = [red: number, green: number, blue: number]
export type ReadPixels = (item: PhotoItem) => Pixels | null

const curveSteps = 8
const samplesPerRun = 8

function pointsOf(path: Path): [number, number][] {
  const points: [number, number][] = []
  for (const step of path) {
    if (step[0] === 'Z') continue
    if (step[0] !== 'C') {
      points.push([step[1], step[2]])
      continue
    }
    const [, x1, y1, x2, y2, x, y] = step
    const [startX, startY] = points.at(-1) ?? [x, y]
    for (let count = 1; count <= curveSteps; count++) {
      const at = count / curveSteps
      const left = 1 - at
      const mix = (a: number, b: number, c: number, d: number) =>
        left ** 3 * a + 3 * left ** 2 * at * b + 3 * left * at ** 2 * c + at ** 3 * d
      points.push([mix(startX, x1, x2, x), mix(startY, y1, y2, y)])
    }
  }
  return points
}

function holds(path: Path, x: number, y: number): boolean {
  const points = pointsOf(path)
  let inside = false
  for (const [index, [ax, ay]] of points.entries()) {
    const [bx, by] = points.at(index - 1) ?? [ax, ay]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

function pixelAt({ width, height, data }: Pixels, x: number, y: number): Rgb | null {
  if (x < 0 || y < 0 || x >= 1 || y >= 1) return null
  const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4
  return [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0]
}

export function withLook(pixels: Pixels, item: PhotoItem): Pixels {
  if (!changesPixels(item.look)) return pixels
  const data = pixels.data.slice()
  applyLook(data, 4, item.look, pixels.width)
  return { ...pixels, data }
}

function colorBehind(items: PrintedItem[], x: number, y: number, read: ReadPixels): Rgb | null {
  let color: Rgb | null = [255, 255, 255]
  for (const item of items) {
    if (item.kind === 'text' || item.kind === 'shadow') continue
    const [ownX, ownY] = apply(invert(item.matrix), x, y)
    if (item.kind === 'shape') {
      if (item.fill && holds(item.path, ownX, ownY)) color = toRgb(item.fill)
      continue
    }
    if (!holds(item.clip, ownX, ownY)) continue
    const pixels = read(item)
    const found = pixels && pixelAt(pixels, ...apply(invert(item.picture), ownX, ownY))
    if (pixels && !found) continue
    const { opacity } = item
    const under: Rgb | null = color
    if (!found) color = null
    else if (!under) color = opacity === 1 ? found : null
    else {
      color = [0, 1, 2].map(
        (part) => (found[part] ?? 0) * opacity + (under[part] ?? 0) * (1 - opacity),
      ) as Rgb
    }
  }
  return color
}

const toLinear = (color: Rgb): Rgb =>
  color.map((part) => {
    const share = part / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  }) as Rgb

function brightness(color: Rgb): number {
  const [r, g, b] = toLinear(color)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [low = 0, high = 0] = [brightness(a), brightness(b)].toSorted((one, two) => one - two)
  return (high + 0.05) / (low + 0.05)
}

export function hiddenShare(text: TextItem, beneath: PrintedItem[], read: ReadPixels): number {
  const least = 2
  let [seen, lost] = [0, 0]
  for (const run of text.lines.filter(({ fits }) => fits).flatMap(({ runs }) => runs)) {
    if (!run.text.trim()) continue
    for (let count = 0; count < samplesPerRun; count++) {
      const along = run.x + (run.width * (count + 0.5)) / samplesPerRun
      const behind = colorBehind(
        beneath,
        ...apply(text.matrix, along, run.y - run.size * 0.3),
        read,
      )
      if (!behind) continue
      seen++
      if (contrast(toRgb(run.color), behind) < least) lost++
    }
  }
  return seen ? lost / seen : 0
}

const curve = (value: number) => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116)

function toLab(color: Rgb): Rgb {
  const [r, g, b] = toLinear(color)
  const x = curve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505)
  const y = curve(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = curve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

export function losesColor(color: Rgb, printed: (color: Rgb) => Rgb): boolean {
  const leastLoss = 18
  const strength = ([, a, b]: Rgb) => Math.hypot(a, b)
  return strength(toLab(color)) - strength(toLab(printed(color))) >= leastLoss
}

export function shareLosingColor(
  { width, height, data }: Pixels,
  printed: (color: Rgb) => Rgb,
): number {
  const step = Math.max(1, Math.floor((width * height) / 1000))
  let [seen, lost] = [0, 0]
  for (let at = 0; at < data.length; at += step * 4) {
    seen++
    if (losesColor([data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0], printed)) lost++
  }
  return seen ? lost / seen : 0
}

export function inkBox({ lines }: TextItem): Box | null {
  const runs = lines
    .filter(({ fits }) => fits)
    .flatMap((line) => line.runs)
    .filter(({ text }) => text.trim())
  if (!runs.length) return null
  const left = Math.min(...runs.map(({ x }) => x))
  const top = Math.min(...runs.map(({ y, size }) => y - size * 0.7))
  const right = Math.max(...runs.map(({ x, width }) => x + width))
  const bottom = Math.max(...runs.map(({ y, size }) => y + size * 0.2))
  return { x: left, y: top, width: right - left, height: bottom - top }
}
