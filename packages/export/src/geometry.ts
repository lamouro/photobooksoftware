import type { Box } from '@photobook/core'
import type { Matrix, Path } from '@photobook/render'

export const apply = ([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] => [
  a * x + c * y + e,
  b * x + d * y + f,
]

export function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const size = a * d - b * c
  return [d / size, -b / size, -c / size, a / size, (c * f - d * e) / size, (b * e - a * f) / size]
}

export function bounds(path: Path, matrix: Matrix): Box {
  const points = path.flatMap(([, ...values]) =>
    values.flatMap((x, index) => (index % 2 ? [] : [apply(matrix, x, values[index + 1] ?? 0)])),
  )
  const [left, top] = points.reduce(
    ([x, y], [px, py]) => [Math.min(x, px), Math.min(y, py)],
    [Infinity, Infinity],
  )
  const [right, bottom] = points.reduce(
    ([x, y], [px, py]) => [Math.max(x, px), Math.max(y, py)],
    [-Infinity, -Infinity],
  )
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function overlap(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const width = Math.min(a.x + a.width, b.x + b.width) - x
  const height = Math.min(a.y + a.height, b.y + b.height) - y
  return width > 0 && height > 0 ? { x, y, width, height } : null
}
