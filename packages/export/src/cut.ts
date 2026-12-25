import type { Box } from '@photobook/core'

export type Point = [x: number, y: number]
type Anchor = [...Point, ...Point, ...Point]
export type Outline = { points: Anchor[]; closed: boolean }
type Curve = [Point, Point, Point, Point]
type Depth = (point: Point) => number

const steps = 16
const close = 1e-6

const between = ([ax, ay]: Point, [bx, by]: Point, t: number): Point => [
  ax + (bx - ax) * t,
  ay + (by - ay) * t,
]

function split([a, b, c, d]: Curve, t: number): [Curve, Curve] {
  const [ab, bc, cd] = [between(a, b, t), between(b, c, t), between(c, d, t)]
  const [first, second] = [between(ab, bc, t), between(bc, cd, t)]
  const middle = between(first, second, t)
  return [
    [a, ab, first, middle],
    [middle, second, cd, d],
  ]
}

function crossings(curve: Curve, depth: Depth): number[] {
  const isIn = (t: number) => depth(split(curve, t)[0][3]) > 0
  return Array.from({ length: steps }, (_, index) => index).flatMap((index) => {
    let [from, to] = [index / steps, (index + 1) / steps]
    const isInAtStart = isIn(from)
    if (isIn(to) === isInAtStart) return []
    for (let halving = 0; halving < 40; halving += 1) {
      const middle = (from + to) / 2
      if (isIn(middle) === isInAtStart) from = middle
      else to = middle
    }
    return [to]
  })
}

function inside(curve: Curve, depth: Depth): Curve[] {
  const pieces: Curve[] = []
  let [rest, start] = [curve, 0]
  for (const at of crossings(curve, depth)) {
    const [piece, after] = split(rest, (at - start) / (1 - start))
    pieces.push(piece)
    ;[rest, start] = [after, at]
  }
  return [...pieces, rest].filter((piece) => depth(split(piece, 0.5)[0][3]) > 0)
}

function joined(curves: Curve[]): Curve[] {
  return curves.flatMap((curve, index) => {
    const [from] = curve
    const [, , , to] = curves.at(index - 1) ?? curve
    const gap = Math.hypot(from[0] - to[0], from[1] - to[1])
    return gap > close ? [[to, to, from, from], curve] : [curve]
  })
}

export function cutOutline({ points }: Outline, area: Box): Outline | null {
  const curves = points.map(([x, y, , , outX, outY], index): Curve => {
    const [nextX, nextY, inX, inY] = points[(index + 1) % points.length] ?? [x, y, x, y]
    return [
      [x, y],
      [outX, outY],
      [inX, inY],
      [nextX, nextY],
    ]
  })
  const sides: Depth[] = [
    ([x]) => x - area.x,
    ([, y]) => y - area.y,
    ([x]) => area.x + area.width - x,
    ([, y]) => area.y + area.height - y,
  ]
  const isWhole = sides.every((depth) => curves.flat().every((point) => depth(point) > -0.01))
  if (isWhole) return { points, closed: true }
  const kept = sides.reduce(
    (left, depth) => joined(left.flatMap((each) => inside(each, depth))),
    curves,
  )
  const anchors = kept.map(([[x, y], [outX, outY]], index): Anchor => {
    const [, , [inX, inY]] = kept.at(index - 1) ?? kept[0]!
    return [x, y, inX, inY, outX, outY]
  })
  return anchors.length ? { points: anchors, closed: true } : null
}
