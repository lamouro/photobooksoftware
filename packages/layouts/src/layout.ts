import type { Book, Box, FieldName, Id, PageObject, Spacing, TextBox, Theme } from '@photobook/core'
import { bleedBox, pageSheet, type Sheet } from '@photobook/render'
import { coverGeometry } from './cover.ts'
import { facingPages } from './objects.ts'

export type Area = 'page' | 'left' | 'right' | 'both' | 'front' | 'back' | 'cover'
export type Share = [x: number, y: number, width: number, height: number]
type SlotBase = { on: Area; box: Share; bleed: boolean; angle: number; overlaps: boolean }
export type PhotoSlot = SlotBase & { kind: 'photo'; frame: Partial<Theme['frame']> | null }
export type TextSlot = SlotBase & {
  kind: 'text'
  styleId: Id
  fields: FieldName[]
  captionOf: number | null
  panel: boolean
  align: 'left' | 'center' | 'right' | null
  verticalAlign: TextBox['verticalAlign']
  columns: number
}
export type Slot = PhotoSlot | TextSlot
export type LayoutKind = 'page' | 'spread' | 'cover'
export type Layout = { id: Id; name: string; kind: LayoutKind; slots: Slot[] }

type Ground = { sheet: Sheet; left: number; pageId: Id }
type Room = { safe: Box; bleed: Box; grounds: Ground[] }
export type Part = { pageId: Id; box: Box }
export type Placement = { slot: Slot; whole: Box; parts: Part[] }

const usualSide = 576
const usualSpacing = { gap: 9, margin: 36 }

export const photoSlots = ({ slots }: Layout): PhotoSlot[] =>
  slots.filter((slot) => slot.kind === 'photo')

export function defaultSpacing({ spec, theme, pageNumbers, styles }: Book): Spacing {
  const { trim, profile } = spec
  const scale = Math.min(trim.width, trim.height) / usualSide
  const { gap, margin = usualSpacing.margin } = theme ?? usualSpacing
  const number = styles[pageNumbers.styleId]
  const numberRoom =
    pageNumbers.shown && number ? number.text.size * number.paragraph.lineSpacing + 6 : 0
  return {
    gap: gap * scale,
    margin: Math.max(margin * scale, profile.safeMargin + numberRoom),
  }
}

export const spacingOf = (book: Book, pageId: Id): Spacing =>
  book.pages.find(({ id }) => id === pageId)?.spacing ?? defaultSpacing(book)

const inside = ({ width, height }: Sheet['trim'], margin: number): Box => ({
  x: margin,
  y: margin,
  width: width - 2 * margin,
  height: height - 2 * margin,
})

function roomFor(book: Book, pageId: Id, area: Area, asked: number): Room {
  const { trim, profile } = book.spec
  const most = Math.min(trim.width, trim.height) / 3
  const margin = Math.min(most, Math.max(asked, profile.safeMargin))
  if (area === 'front' || area === 'back' || area === 'cover') {
    const geometry = coverGeometry(book)
    const { sheet, panels } = geometry
    const whole = bleedBox(sheet)
    const grounds = [{ sheet, left: 0, pageId }]
    if (area === 'cover') return { safe: inside(sheet.trim, margin), bleed: whole, grounds }
    const panel = panels[area]
    const [left, right] = geometry.hasFlaps
      ? [panel.x, panel.x + panel.width]
      : area === 'front'
        ? [panel.x, whole.x + whole.width]
        : [whole.x, panel.x + panel.width]
    const bleed = { x: left, y: whole.y, width: right - left, height: whole.height }
    return { safe: geometry.safe[area], bleed, grounds }
  }
  const page = book.pages.find(({ id }) => id === pageId)
  if (area === 'page') {
    if (!page) throw new Error('This layout is for a page')
    const sheet = pageSheet(book, page)
    const grounds = [{ sheet, left: 0, pageId }]
    return { safe: inside(sheet.trim, margin), bleed: bleedBox(sheet), grounds }
  }
  const facing = facingPages(book, pageId)
  if (!facing) throw new Error('This layout needs two facing pages')
  const [leftPage, rightPage] = facing
  const [leftSheet, rightSheet] = facing.map((item) => pageSheet(book, item)) as [Sheet, Sheet]
  const left = { sheet: leftSheet, left: 0, pageId: leftPage.id }
  const right = { sheet: rightSheet, left: trim.width, pageId: rightPage.id }
  const safe = inside(trim, margin)
  if (area === 'left') return { safe, bleed: bleedBox(leftSheet), grounds: [left] }
  if (area === 'right') {
    return { safe, bleed: bleedBox(rightSheet), grounds: [{ ...right, left: 0 }] }
  }
  const outer = { x: -leftSheet.bleed.left, y: -leftSheet.bleed.top }
  return {
    safe: { ...safe, width: 2 * trim.width - 2 * margin },
    bleed: {
      ...outer,
      width: 2 * trim.width + leftSheet.bleed.left + rightSheet.bleed.right,
      height: bleedBox(leftSheet).height,
    },
    grounds: [left, right],
  }
}

const tiny = 1e-6
const isBetween = (edge: number) => edge > 2 * tiny && edge < 1 - 2 * tiny

function fitted({ kind, box: [x, y, width, height], bleed }: Slot, room: Room, gap: number): Box {
  const place = (edge: number, start: 'x' | 'y', size: 'width' | 'height', side: 1 | -1) => {
    const area = bleed && Math.abs(edge - (side > 0 ? 0 : 1)) < tiny / 2 ? room.bleed : room.safe
    return (
      area[start] +
      edge * area[size] +
      (isBetween(edge) && !(kind === 'text' && start === 'y') ? (side * gap) / 2 : 0)
    )
  }
  const [left, right] = [place(x, 'x', 'width', 1), place(x + width, 'x', 'width', -1)]
  const [top, bottom] = [place(y, 'y', 'height', 1), place(y + height, 'y', 'height', -1)]
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) }
}

function partOn(whole: Box, { sheet, left, pageId }: Ground): Part[] {
  const from = Math.max(whole.x, left - sheet.bleed.left)
  const to = Math.min(whole.x + whole.width, left + sheet.trim.width + sheet.bleed.right)
  return to - from > 1 ? [{ pageId, box: { ...whole, x: from - left, width: to - from } }] : []
}

export function arrange(
  book: Book,
  pageId: Id,
  { kind, slots }: Layout,
  spacing: Spacing = spacingOf(book, pageId),
): Placement[] {
  const gap = kind === 'cover' ? defaultSpacing(book).gap : spacing.gap
  const rooms = new Map<Area, Room>()
  return slots.map((slot) => {
    const room = rooms.get(slot.on) ?? roomFor(book, pageId, slot.on, spacing.margin)
    rooms.set(slot.on, room)
    const whole = fitted(slot, room, gap)
    const [ground] = room.grounds
    const crosses =
      room.grounds.length > 1 &&
      whole.x < book.spec.trim.width &&
      whole.x + whole.width > book.spec.trim.width
    if (crosses) return { slot, whole, parts: room.grounds.flatMap((item) => partOn(whole, item)) }
    const holder = room.grounds.find(({ left }) => left > 0 && whole.x >= left) ?? ground
    if (!holder) throw new Error('A layout needs a page')
    const box = { ...whole, x: whole.x - holder.left }
    return { slot, whole, parts: [{ pageId: holder.pageId, box }] }
  })
}

export function shareOf(
  box: Box,
  safe: Box,
  trim: Sheet['trim'],
  gap: { across: number; down: number },
): { box: Share; bleed: boolean } {
  let bleed = false
  const edgesOf = (
    [from, to]: [number, number],
    [start, size, whole]: [number, number, number],
    by: number,
  ) =>
    ([1, -1] as const).map((side) => {
      const at = side > 0 ? from : to
      if (side > 0 ? at < -tiny : at > whole + tiny) {
        bleed = true
        return side > 0 ? 0 : 1
      }
      const share = (at - start) / size
      if (isBetween(share)) {
        return Math.min(1 - tiny, Math.max(tiny, share - (side * by) / 2 / size))
      }
      return Math.abs(share - (side > 0 ? 0 : 1)) < tiny ? share + side * tiny : share
    }) as [number, number]
  const across: [number, number, number] = [safe.x, safe.width, trim.width]
  const down: [number, number, number] = [safe.y, safe.height, trim.height]
  const [left, right] = edgesOf([box.x, box.x + box.width], across, gap.across)
  const [top, bottom] = edgesOf([box.y, box.y + box.height], down, gap.down)
  return { box: [left, top, right - left, bottom - top], bleed }
}

const opposite: Partial<Record<Area, Area>> = { left: 'right', right: 'left' }
const mirrorMark = '.mirrored'

export function mirrorLayout(layout: Layout): Layout {
  return {
    ...layout,
    id: layout.id.endsWith(mirrorMark)
      ? layout.id.slice(0, -mirrorMark.length)
      : `${layout.id}${mirrorMark}`,
    slots: layout.slots.map((slot) => ({
      ...slot,
      on: opposite[slot.on] ?? slot.on,
      box: [1 - slot.box[0] - slot.box[2], slot.box[1], slot.box[2], slot.box[3]],
      angle: slot.angle && -slot.angle,
    })),
  }
}

export function findLayout(layouts: Layout[], id: Id | null): Layout | undefined {
  if (id === null) return undefined
  const plain = id.endsWith(mirrorMark) ? id.slice(0, -mirrorMark.length) : id
  const found = layouts.find((layout) => layout.id === plain)
  return found && plain !== id ? mirrorLayout(found) : found
}

export function readingOrder<T extends { box: Box }>(items: T[]): T[] {
  if (items.length < 2) return items
  for (const [start, size] of [
    ['y', 'height'],
    ['x', 'width'],
  ] as const) {
    const sorted = items.toSorted((a, b) => a.box[start] - b.box[start])
    const groups: T[][] = []
    let end = -Infinity
    for (const item of sorted) {
      const box = item.box
      if (box[start] >= end - Math.min(2, box[size] / 4)) groups.push([])
      groups.at(-1)?.push(item)
      end = Math.max(end, box[start] + box[size])
    }
    if (groups.length > 1) return groups.flatMap(readingOrder)
  }
  return items.toSorted((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
}

export const boxOf = ({ x, y, width, height }: PageObject): Box => ({ x, y, width, height })
