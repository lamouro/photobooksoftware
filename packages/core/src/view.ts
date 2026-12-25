import type { Box, Point } from './book.ts'

export type View = { scale: number; x: number; y: number }
type Size = { width: number; height: number }

export const fullSize = 96 / 72
const limits = { least: 0.1 * fullSize, most: 8 * fullSize }

export const toScreen = ({ scale, x, y }: View, point: Point): Point => ({
  x: point.x * scale + x,
  y: point.y * scale + y,
})

export const toSpread = ({ scale, x, y }: View, point: Point): Point => ({
  x: (point.x - x) / scale,
  y: (point.y - y) / scale,
})

export function zoomAt(view: View, at: Point, wanted: number): View {
  const scale = Math.min(limits.most, Math.max(limits.least, wanted))
  const still = toSpread(view, at)
  return { scale, x: at.x - still.x * scale, y: at.y - still.y * scale }
}

export function fitView(box: Box, size: Size, margin: number): View {
  const room = (length: number) => Math.max(1, length - 2 * margin)
  const scale = Math.min(
    limits.most,
    Math.max(limits.least, Math.min(room(size.width) / box.width, room(size.height) / box.height)),
  )
  return {
    scale,
    x: size.width / 2 - (box.x + box.width / 2) * scale,
    y: size.height / 2 - (box.y + box.height / 2) * scale,
  }
}

export const crisp = (at: number, ratio: number): number =>
  Math.round(ratio) % 2
    ? (Math.round(at * ratio - 0.5) + 0.5) / ratio
    : Math.round(at * ratio) / ratio

const steps = [0.125, 0.25, 0.5, 1, 2, 5, 10, 20, 50]
const labelRoom = 48

export function rulerMarks(
  from: number,
  to: number,
  pointsPerUnit: number,
  scale: number,
): { at: number; label: string | null }[] {
  const step = steps.find((size) => size * pointsPerUnit * scale >= labelRoom) ?? 50
  const small = step / 4
  const first = Math.ceil(from / pointsPerUnit / small)
  const last = Math.floor(to / pointsPerUnit / small)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => ({
    at: (first + index) * small * pointsPerUnit,
    label: (first + index) % 4 ? null : String((first + index) * small),
  }))
}
