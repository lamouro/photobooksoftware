import type { Box, Point } from './book.ts'
import { apply, placeBox } from './matrix.ts'

export type Turned = Box & { angle: number }

export const center = ({ x, y, width, height }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
})

export const corners = (box: Turned): Point[] => {
  const { width, height } = box
  const matrix = placeBox(box)
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ].map((point) => apply(matrix, point))
}

export function around(points: Point[]): Box {
  const xs = points.map(({ x }) => x)
  const ys = points.map(({ y }) => y)
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export const bounds = (box: Turned): Box => {
  const { x, y, width, height, angle } = box
  return angle % 360 ? around(corners(box)) : { x, y, width, height }
}

export const union = (boxes: Box[]): Box =>
  around(
    boxes.flatMap(({ x, y, width, height }) => [
      { x, y },
      { x: x + width, y: y + height },
    ]),
  )

export const between = (from: Point, to: Point): Box => around([from, to])

export const touches = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

export function turnPoint({ x, y }: Point, degrees: number, about: Point = { x: 0, y: 0 }): Point {
  const angle = (degrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const [dx, dy] = [x - about.x, y - about.y]
  return { x: about.x + dx * cos - dy * sin, y: about.y + dx * sin + dy * cos }
}

export function holds(box: Turned, point: Point, slack = 0): boolean {
  const { x, y } = turnPoint(point, -box.angle, center(box))
  return (
    x >= box.x - slack &&
    x <= box.x + box.width + slack &&
    y >= box.y - slack &&
    y <= box.y + box.height + slack
  )
}
