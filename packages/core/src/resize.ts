import type { Box, PageObject, Point } from './book.ts'
import { center, type Turned, turnPoint } from './boxes.ts'
import type { ObjectChanges } from './spread.ts'

export type Handle = { x: -1 | 0 | 1; y: -1 | 0 | 1 }
export type ResizeOptions = { keep: boolean; fromCenter: boolean }

export const handles: Handle[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
]
export const smallest = 4

export function handlePoint(box: Turned, handle: Handle): Point {
  const middle = center(box)
  const point = {
    x: middle.x + (handle.x * box.width) / 2,
    y: middle.y + (handle.y * box.height) / 2,
  }
  return turnPoint(point, box.angle, middle)
}

export function resizeBox(
  box: Turned,
  handle: Handle,
  by: Point,
  { keep, fromCenter }: ResizeOptions,
): Box {
  const local = turnPoint(by, -box.angle)
  const reach = fromCenter ? 2 : 1
  let width = Math.max(smallest, box.width + handle.x * local.x * reach)
  let height = Math.max(smallest, box.height + handle.y * local.y * reach)
  if (keep && box.width && box.height) {
    const across = width / box.width
    const down = height / box.height
    const wanted =
      handle.x && handle.y
        ? Math.abs(across - 1) > Math.abs(down - 1)
          ? across
          : down
        : across * down
    const scale = Math.max(wanted, smallest / Math.min(box.width, box.height))
    width = box.width * scale
    height = box.height * scale
  }
  const middle = center(box)
  const shift = fromCenter
    ? { x: 0, y: 0 }
    : turnPoint(
        { x: (handle.x * (width - box.width)) / 2, y: (handle.y * (height - box.height)) / 2 },
        box.angle,
      )
  return {
    x: middle.x + shift.x - width / 2,
    y: middle.y + shift.y - height / 2,
    width,
    height,
  }
}

export function stretch(objects: PageObject[], from: Box, to: Box): ObjectChanges {
  const across = from.width ? to.width / from.width : 1
  const down = from.height ? to.height / from.height : 1
  return Object.fromEntries(
    objects.map((object) => {
      const middle = center(object)
      const quarter = Math.abs(object.angle % 180) === 90
      const width = object.width * (quarter ? down : across)
      const height =
        object.kind === 'line' ? object.height : object.height * (quarter ? across : down)
      return [
        object.id,
        {
          x: to.x + (middle.x - from.x) * across - width / 2,
          y: to.y + (middle.y - from.y) * down - height / 2,
          width,
          height,
        },
      ]
    }),
  )
}

export const needsEvenStretch = (objects: PageObject[]): boolean =>
  objects.some(({ angle }) => angle % 90 !== 0)

export const tidyAngle = (angle: number): number => {
  const turned = ((angle % 360) + 360) % 360
  return turned > 180 ? turned - 360 : turned
}

export function turnObjects(objects: PageObject[], about: Point, degrees: number): ObjectChanges {
  return Object.fromEntries(
    objects.map((object) => {
      const middle = turnPoint(center(object), degrees, about)
      return [
        object.id,
        {
          x: middle.x - object.width / 2,
          y: middle.y - object.height / 2,
          angle: tidyAngle(object.angle + degrees),
        },
      ]
    }),
  )
}

export const angleBetween = (about: Point, from: Point, to: Point): number =>
  ((Math.atan2(to.y - about.y, to.x - about.x) - Math.atan2(from.y - about.y, from.x - about.x)) *
    180) /
  Math.PI
