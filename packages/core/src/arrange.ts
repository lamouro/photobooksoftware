import type { Box, Id, Page, PageObject, Point } from './book.ts'
import { bounds, union } from './boxes.ts'
import type { Command } from './commands.ts'
import { type Axis, spanOf } from './snap.ts'
import type { ObjectChanges } from './spread.ts'

export type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
type Unit = { objects: PageObject[]; box: Box }

export const boxOf = (objects: PageObject[]): Box => union(objects.map(bounds))

function unitsOf(objects: PageObject[]): Unit[] {
  const units = Map.groupBy(objects, ({ id, groupId }) => groupId ?? id)
  return [...units.values()].map((items) => ({ objects: items, box: boxOf(items) }))
}

export const moveObjects = (objects: PageObject[], { x, y }: Point): ObjectChanges =>
  Object.fromEntries(objects.map((object) => [object.id, { x: object.x + x, y: object.y + y }]))

const places: Record<Edge, { axis: Axis; at: 0 | 0.5 | 1 }> = {
  left: { axis: 'x', at: 0 },
  center: { axis: 'x', at: 0.5 },
  right: { axis: 'x', at: 1 },
  top: { axis: 'y', at: 0 },
  middle: { axis: 'y', at: 0.5 },
  bottom: { axis: 'y', at: 1 },
}

const along = (axis: Axis, by: number): Point => (axis === 'x' ? { x: by, y: 0 } : { x: 0, y: by })

const placeOn = (box: Box, { axis, at }: (typeof places)[Edge]): number => {
  const { from, to } = spanOf(box, axis)
  return from + (to - from) * at
}

export function align(objects: PageObject[], edge: Edge, within = boxOf(objects)): ObjectChanges {
  const place = places[edge]
  return Object.assign(
    {},
    ...unitsOf(objects).map((unit) =>
      moveObjects(
        unit.objects,
        along(place.axis, placeOn(within, place) - placeOn(unit.box, place)),
      ),
    ),
  )
}

export function distribute(objects: PageObject[], axis: Axis, gap?: number): ObjectChanges {
  const units = unitsOf(objects)
    .map((unit) => ({ ...unit, span: spanOf(unit.box, axis) }))
    .toSorted((a, b) => a.span.from + a.span.to - b.span.from - b.span.to)
  const [first] = units
  const last = units.at(-1)
  if (!first || !last || units.length < 2) return {}
  const filled = units.reduce((sum, { span }) => sum + span.to - span.from, 0)
  const space = gap ?? (last.span.to - first.span.from - filled) / (units.length - 1)
  let next = first.span.from
  return Object.assign(
    {},
    ...units.map(({ objects: items, span }) => {
      const by = next - span.from
      next += span.to - span.from + space
      return moveObjects(items, along(axis, by))
    }),
  )
}

export function matchSize(objects: PageObject[], what: 'width' | 'height' | 'size'): ObjectChanges {
  const [model, ...others] = objects
  if (!model) return {}
  return Object.fromEntries(
    others.map(({ id, x, y, width, height }) => {
      const wide = what === 'height' ? width : model.width
      const tall = what === 'width' ? height : model.height
      return [
        id,
        { x: x + (width - wide) / 2, y: y + (height - tall) / 2, width: wide, height: tall },
      ]
    }),
  )
}

export type Step = 'forward' | 'backward' | 'front' | 'back'

export function reorder({ id: pageId, objects }: Page, ids: Id[], step: Step): Command[] {
  const isChosen = ({ id }: PageObject) => ids.includes(id)
  const chosen = objects.filter(isChosen)
  if (!chosen.length) return []
  const others = objects.filter((object) => !isChosen(object))
  const below = (index: number) => objects.slice(0, index).filter((item) => !isChosen(item)).length
  const to = {
    front: others.length,
    back: 0,
    forward: Math.min(others.length, below(objects.findLastIndex(isChosen)) + 1),
    backward: Math.max(0, below(objects.findIndex(isChosen)) - 1),
  }[step]
  const next = others.toSpliced(to, 0, ...chosen)
  return next.every((object, index) => object === objects[index])
    ? []
    : [{ type: 'reorderObjects', pageId, objectIds: chosen.map(({ id }) => id), to }]
}
