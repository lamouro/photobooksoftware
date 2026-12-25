import type { FieldName, Id } from '@photobook/core'
import type { Area, Layout, LayoutKind, PhotoSlot, Share, Slot, TextSlot } from './layout.ts'

const base = { on: 'page' as Area, bleed: false, angle: 0, overlaps: false }

export const photo = (box: Share, values: Partial<PhotoSlot> = {}): PhotoSlot => ({
  ...base,
  kind: 'photo',
  frame: null,
  ...values,
  box,
})

export const fullBleed = (box: Share, values: Partial<PhotoSlot> = {}): PhotoSlot =>
  photo(box, { bleed: true, ...values })

export const oval = (box: Share): PhotoSlot => photo(box, { frame: { shape: 'oval' } })

export const text = (styleId: Id, box: Share, values: Partial<TextSlot> = {}): TextSlot => ({
  ...base,
  kind: 'text',
  styleId,
  fields: [],
  captionOf: null,
  panel: false,
  align: null,
  verticalAlign: 'top',
  columns: 1,
  ...values,
  box,
})

export const field = (
  name: FieldName,
  styleId: Id,
  box: Share,
  values: Partial<TextSlot> = {},
): TextSlot => text(styleId, box, { fields: [name], ...values })

export const caption = (
  captionOf: number,
  box: Share,
  align: TextSlot['align'] = null,
  values: Partial<TextSlot> = {},
): TextSlot => field('photoCaption', 'caption', box, { captionOf, align, ...values })

export const grid = (
  columns: number,
  rows: number,
  [x, y, width, height]: Share = [0, 0, 1, 1],
): PhotoSlot[] =>
  Array.from({ length: columns * rows }, (_, index) => {
    const row = Math.floor(index / columns)
    const share: Share = [
      x + ((index % columns) * width) / columns,
      y + (row * height) / rows,
      width / columns,
      height / rows,
    ]
    return photo(share)
  })

export const on = <T extends Slot>(area: Area, slots: T[]): T[] =>
  slots.map((slot) => ({ ...slot, on: area }))

export const makeLayouts = (
  kind: LayoutKind,
  designs: Record<Id, [name: string, ...slots: Slot[]]>,
): Layout[] => Object.entries(designs).map(([id, [name, ...slots]]) => ({ id, name, kind, slots }))
