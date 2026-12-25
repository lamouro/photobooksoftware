import type { Box } from '@photobook/core'
import type { ShadowItem } from './drawing.ts'
import type { Matrix, Path } from './geometry.ts'

export type ShadowPicture = Box & { columns: number; rows: number; alpha: Uint8Array }

const curveSteps = 24
const samples = 4

function corners(path: Path, [a, b, c, d, e, f]: Matrix): [x: number, y: number][] {
  const points: [number, number][] = []
  for (const step of path) {
    if (step[0] === 'M' || step[0] === 'L') points.push([step[1], step[2]])
    if (step[0] !== 'C') continue
    const [, x1, y1, x2, y2, x3, y3] = step
    const [x0, y0] = points.at(-1) ?? [x1, y1]
    for (let index = 1; index <= curveSteps; index++) {
      const t = index / curveSteps
      const u = 1 - t
      const [p, q, r, s] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]
      points.push([p * x0 + q * x1 + r * x2 + s * x3, p * y0 + q * y1 + r * y2 + s * y3])
    }
  }
  return points.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])
}

function blurred(source: Float32Array, stride: number, count: number, sigma: number): Float32Array {
  const reach = Math.ceil(sigma * 3)
  const weights = Array.from({ length: 2 * reach + 1 }, (_, index) =>
    Math.exp(-((index - reach) ** 2) / (2 * sigma * sigma)),
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return source.map((_, index) => {
    const place = Math.floor(index / stride) % count
    let sum = 0
    for (let offset = -reach; offset <= reach; offset++) {
      if (place + offset < 0 || place + offset >= count) continue
      sum += (source[index + offset * stride] ?? 0) * (weights[offset + reach] ?? 0)
    }
    return sum / total
  })
}

export function shadowPicture(item: ShadowItem, pixelsPerPoint: number): ShadowPicture {
  const points = corners(item.path, item.matrix)
  const margin = item.spread * 3
  const xs = points.map(([x]) => x + item.dx)
  const ys = points.map(([, y]) => y + item.dy)
  const left = Math.min(...xs) - margin
  const top = Math.min(...ys) - margin
  const columns = Math.ceil((Math.max(...xs) + margin - left) * pixelsPerPoint)
  const rows = Math.ceil((Math.max(...ys) + margin - top) * pixelsPerPoint)
  const shape = new Float32Array(columns * rows)
  for (let sample = 0; sample < rows * samples; sample++) {
    const y = (sample + 0.5) / samples / pixelsPerPoint + top
    const crossings = xs.flatMap((x1, index) => {
      const y1 = ys[index] ?? 0
      const x2 = xs[(index + 1) % xs.length] ?? 0
      const y2 = ys[(index + 1) % ys.length] ?? 0
      return y1 > y === y2 > y ? [] : [x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)]
    })
    if (!crossings.length) continue
    const from = (Math.min(...crossings) - left) * pixelsPerPoint
    const to = (Math.max(...crossings) - left) * pixelsPerPoint
    const row = Math.floor(sample / samples) * columns
    for (let column = Math.floor(from); column < to; column++) {
      const covered = Math.min(to, column + 1) - Math.max(from, column)
      shape[row + column] = (shape[row + column] ?? 0) + covered / samples
    }
  }
  const sigma = item.spread * pixelsPerPoint
  const soft = blurred(blurred(shape, 1, columns, sigma), columns, rows, sigma)
  return {
    x: left,
    y: top,
    width: columns / pixelsPerPoint,
    height: rows / pixelsPerPoint,
    columns,
    rows,
    alpha: Uint8Array.from(soft, (value) => Math.round(value * item.opacity * 255)),
  }
}
