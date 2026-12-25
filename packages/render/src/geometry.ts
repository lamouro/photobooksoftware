import type { Box } from '@photobook/core'

export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number]
type PathStep =
  | ['M' | 'L', x: number, y: number]
  | ['C', x1: number, y1: number, x2: number, y2: number, x: number, y: number]
  | ['Z']
export type Path = PathStep[]

export const identity: Matrix = [1, 0, 0, 1, 0, 0]

export const multiply = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
]

export const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y]

export function turn(degrees: number): Matrix {
  const angle = (degrees * Math.PI) / 180
  return [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]
}

export const placeBox = ({ x, y, width, height, angle }: Box & { angle: number }): Matrix =>
  [move(x + width / 2, y + height / 2), turn(angle), move(-width / 2, -height / 2)].reduce(multiply)

export const grow = ({ x, y, width, height }: Box, by: number): Box => ({
  x: x - by,
  y: y - by,
  width: Math.max(0, width + 2 * by),
  height: Math.max(0, height + 2 * by),
})

export const rectangle = ({ x, y, width, height }: Box): Path => [
  ['M', x, y],
  ['L', x + width, y],
  ['L', x + width, y + height],
  ['L', x, y + height],
  ['Z'],
]

export function rounded({ x, y, width, height }: Box, radiusX: number, radiusY = radiusX): Path {
  const right = x + width
  const bottom = y + height
  const bend = (4 / 3) * (Math.SQRT2 - 1)
  const [dx, dy] = [radiusX * (1 - bend), radiusY * (1 - bend)]
  return [
    ['M', x + radiusX, y],
    ['L', right - radiusX, y],
    ['C', right - dx, y, right, y + dy, right, y + radiusY],
    ['L', right, bottom - radiusY],
    ['C', right, bottom - dy, right - dx, bottom, right - radiusX, bottom],
    ['L', x + radiusX, bottom],
    ['C', x + dx, bottom, x, bottom - dy, x, bottom - radiusY],
    ['L', x, y + radiusY],
    ['C', x, y + dy, x + dx, y, x + radiusX, y],
    ['Z'],
  ]
}

export const oval = (box: Box): Path => rounded(box, box.width / 2, box.height / 2)
