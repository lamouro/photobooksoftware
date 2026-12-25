import {
  angleBetween,
  type Axis,
  between,
  type Book,
  bounds,
  boxOf,
  center,
  changeOnSpread,
  copyObjects,
  frameAt,
  type Handle,
  type Id,
  isOverSpread,
  moveObjects,
  needsEvenStretch,
  type PageObject,
  pasteObjects,
  type PlacedGuide,
  type Point,
  removeGuide,
  resizeBox,
  type SnapMark,
  snapMove,
  snapPixels,
  snapPoint,
  type SnapTargets,
  snapTargets,
  type SnapTo,
  type Spread,
  spreadObjects,
  stretch,
  touches,
  turnObjects,
  withCaptions,
} from '@photobook/core'
import type { Preview } from './preview.ts'

export type Keys = { shift: boolean; alt: boolean; ctrl: boolean }
export type Gesture = (at: Point, keys: Keys) => Preview
export type Scene = { book: Book; spread: Spread; scale: number; snapTo: SnapTo }

const nothing: SnapTargets = { x: [], y: [], boxes: [] }
const turnStep = 15

export const objectsOn = ({ book, spread }: Pick<Scene, 'book' | 'spread'>, ids?: Id[]) =>
  spreadObjects(book, spread)
    .map(({ object }) => object)
    .filter(({ id }) => !ids || ids.includes(id))

export const movable = (scene: Pick<Scene, 'book' | 'spread'>, ids: Id[]): PageObject[] =>
  objectsOn(scene, ids).filter(({ locked, hidden }) => !locked && !hidden)

export const byGroup = (objects: PageObject[], ids: Id[], inside: Id | null): Id[] => {
  const groups = new Set(
    objects.flatMap(({ id, groupId }) =>
      ids.includes(id) && groupId && groupId !== inside ? [groupId] : [],
    ),
  )
  return objects
    .filter(({ id, groupId }) => ids.includes(id) || (groupId && groups.has(groupId)))
    .map(({ id }) => id)
}

export function moveGesture(scene: Scene, selection: Id[], start: Point): Gesture {
  const { book, spread, scale, snapTo } = scene
  const objects = movable(scene, withCaptions(book, selection))
  const box = boxOf(objects)
  const ids = objects.map(({ id }) => id)
  const targets = snapTargets(book, spread, ids, snapTo)
  const everything = snapTargets(book, spread, [], snapTo)
  const clip = copyObjects(book, spread, ids)
  return (at, { shift, alt, ctrl }) => {
    const by = { x: at.x - start.x, y: at.y - start.y }
    const still = shift ? (Math.abs(by.x) > Math.abs(by.y) ? 'y' : 'x') : null
    if (still) by[still] = 0
    const found = ctrl ? nothing : alt ? everything : targets
    const snapped = snapMove(
      { ...box, x: box.x + by.x, y: box.y + by.y },
      still ? { ...found, [still]: [] } : found,
      snapPixels / scale,
    )
    const step = {
      x: still === 'x' ? 0 : by.x + snapped.x,
      y: still === 'y' ? 0 : by.y + snapped.y,
    }
    const marks = snapped.marks.filter(({ axis, kind }) => kind === 'gap' || axis !== still)
    if (!alt) {
      return { commands: changeOnSpread(book, spread, moveObjects(objects, step)), marks }
    }
    const pasted = pasteObjects(book, spread, clip, step)
    return { commands: pasted.commands, selection: pasted.ids, marks }
  }
}

export function resizeGesture(
  scene: Scene,
  selection: Id[],
  handle: Handle,
  start: Point,
): Gesture {
  const { book, spread, scale, snapTo } = scene
  const objects = movable(scene, selection)
  const [only] = objects.length === 1 ? objects : []
  const box = only ?? { ...boxOf(objects), angle: 0 }
  const targets = snapTargets(
    book,
    spread,
    objects.map(({ id }) => id),
    snapTo,
  )
  const even = !only && needsEvenStretch(objects)
  return (at, { shift, alt, ctrl }) => {
    const options = { keep: shift || even, fromCenter: alt }
    let by = { x: at.x - start.x, y: at.y - start.y }
    let marks: SnapMark[] = []
    if (!ctrl && box.angle === 0) {
      const next = resizeBox(box, handle, by, options)
      const edge = {
        x: handle.x ? next.x + (handle.x > 0 ? next.width : 0) : null,
        y: handle.y ? next.y + (handle.y > 0 ? next.height : 0) : null,
      }
      const snapped = snapPoint(edge, targets, snapPixels / scale)
      if (options.keep) {
        const useX = snapped.x && (!snapped.y || Math.abs(snapped.x) <= Math.abs(snapped.y))
        const reach = alt ? 2 : 1
        const across = (next.width + handle.x * snapped.x * reach) / box.width
        const down = (next.height + handle.y * snapped.y * reach) / box.height
        const grown = useX ? across : down
        by = {
          x: (handle.x * box.width * (grown - 1)) / reach,
          y: (handle.y * box.height * (grown - 1)) / reach,
        }
        marks = snapped.marks.filter(({ axis }) => axis === (useX ? 'x' : 'y'))
      } else {
        by = { x: by.x + snapped.x, y: by.y + snapped.y }
        marks = snapped.marks
      }
    }
    const next = resizeBox(box, handle, by, options)
    const changes = only ? { [only.id]: next } : stretch(objects, box, next)
    return { commands: changeOnSpread(book, spread, changes), marks }
  }
}

export function turnGesture(scene: Scene, selection: Id[], start: Point): Gesture {
  const { book, spread } = scene
  const objects = movable(scene, selection)
  const [only] = objects.length === 1 ? objects : []
  const about = center(only ?? boxOf(objects))
  const from = only?.angle ?? 0
  return (at, { shift }) => {
    const turned = from + angleBetween(about, start, at)
    const angle = shift ? Math.round(turned / turnStep) * turnStep : turned
    return { commands: changeOnSpread(book, spread, turnObjects(objects, about, angle - from)) }
  }
}

export function marqueeGesture(
  scene: Scene,
  selected: Id[],
  inside: Id | null,
  start: Point,
): Gesture {
  const objects = objectsOn(scene).filter(({ hidden, locked }) => !hidden && !locked)
  return (at, { shift }) => {
    const marquee = between(start, at)
    const touched = objects.filter((object) => touches(bounds(object), marquee)).map(({ id }) => id)
    const selection = byGroup(objects, touched, inside)
    return {
      commands: [],
      marquee,
      selection: shift ? [...new Set([...selected, ...selection])] : selection,
    }
  }
}

export const swapGesture =
  ({ book, spread }: Scene, from: Id): Gesture =>
  (at) => {
    const over = frameAt(book, spread, at)
    const target = over && over.id !== from ? over.id : null
    return { commands: [], target, carried: at }
  }

export function guideGesture(
  { book, spread, scale, snapTo }: Scene,
  axis: Axis,
  moved?: PlacedGuide,
): Gesture {
  const targets = snapTargets(book, spread, [], { ...snapTo, guides: false })
  const removed = moved ? removeGuide(book, spread, moved) : []
  return (point, { ctrl }) => {
    const raw = point[axis]
    const edge = { x: axis === 'x' ? raw : null, y: axis === 'y' ? raw : null }
    const at = raw + (ctrl ? 0 : snapPoint(edge, targets, snapPixels / scale)[axis])
    return isOverSpread(book, spread, axis, at)
      ? { commands: removed, guide: { axis, at } }
      : { commands: removed }
  }
}
