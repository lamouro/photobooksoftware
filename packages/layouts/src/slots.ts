import type {
  FieldName,
  Id,
  Layout,
  LayoutArea,
  LayoutKind,
  LayoutShare,
  LayoutSlot,
  PhotoSlot,
  TextSlot,
} from '@photobook/core'

const base = { on: 'page' as LayoutArea, bleed: false, angle: 0, overlaps: false }

export const photo = (box: LayoutShare, values: Partial<PhotoSlot> = {}): PhotoSlot => ({
  ...base,
  kind: 'photo',
  frame: null,
  ...values,
  box,
})

export const fullBleed = (box: LayoutShare, values: Partial<PhotoSlot> = {}): PhotoSlot =>
  photo(box, { bleed: true, ...values })

export const oval = (box: LayoutShare): PhotoSlot => photo(box, { frame: { shape: 'oval' } })

export const text = (styleId: Id, box: LayoutShare, values: Partial<TextSlot> = {}): TextSlot => ({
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
  box: LayoutShare,
  values: Partial<TextSlot> = {},
): TextSlot => text(styleId, box, { fields: [name], ...values })

export const caption = (
  captionOf: number,
  box: LayoutShare,
  align: TextSlot['align'] = null,
  values: Partial<TextSlot> = {},
): TextSlot => field('photoCaption', 'caption', box, { captionOf, align, ...values })

export const grid = (
  columns: number,
  rows: number,
  [x, y, width, height]: LayoutShare = [0, 0, 1, 1],
): PhotoSlot[] =>
  Array.from({ length: columns * rows }, (_, index) => {
    const row = Math.floor(index / columns)
    const share: LayoutShare = [
      x + ((index % columns) * width) / columns,
      y + (row * height) / rows,
      width / columns,
      height / rows,
    ]
    return photo(share)
  })

export const on = <T extends LayoutSlot>(area: LayoutArea, slots: T[]): T[] =>
  slots.map((slot) => ({ ...slot, on: area }))

export const makeLayouts = (
  kind: LayoutKind,
  designs: Record<Id, [name: string, ...slots: LayoutSlot[]]>,
): Layout[] => Object.entries(designs).map(([id, [name, ...slots]]) => ({ id, name, kind, slots }))
