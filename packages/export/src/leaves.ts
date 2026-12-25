import {
  type Book,
  type Box,
  type Color,
  type Page,
  bleedBox,
  printedPageSheet,
  printedCoverSheet,
} from '@photobook/core'
import { describePage, type PageDrawing, printedItems } from '@photobook/render'
import type { Fonts } from '@photobook/text'

export type Part = { drawing: PageDrawing; x: number; y: number; area: Box }
export type Leaf = {
  width: number
  height: number
  trim: Box
  bleed: Box
  marks: boolean
  parts: Part[]
}
export type Leaves = { count: number; at: (index: number) => Leaf }

const markSpace = 27

function leafOf(drawings: PageDrawing[], marks: boolean): Leaf {
  const [first] = drawings
  if (!first) throw new Error('There is no page to print')
  const last = drawings.at(-1) ?? first
  const margin = marks ? markSpace : 0
  const { left, top, bottom } = first.bleed
  const across = drawings.reduce((sum, { trim }) => sum + trim.width, 0)
  const trim = { ...first.trim, x: margin + left, y: margin + top, width: across }
  const bleed = {
    x: margin,
    y: margin,
    width: left + across + last.bleed.right,
    height: top + first.trim.height + bottom,
  }
  let x = trim.x
  const parts = drawings.map((drawing): Part => {
    const part = { drawing, x, y: trim.y, area: bleedBox(drawing) }
    x += drawing.trim.width
    return part
  })
  const width = bleed.width + 2 * margin
  return { width, height: bleed.height + 2 * margin, trim, bleed, marks, parts }
}

export function pageLeaves(book: Book, fonts: Fonts): Leaves {
  const { spreads, cropMarks } = book.spec.profile
  const { pages } = book
  const groups: Page[][] = []
  for (const [index, page] of pages.entries()) {
    if (spreads && index % 2 === 0 && index > 0) groups.at(-1)?.push(page)
    else groups.push([page])
  }
  const describe = (page: Page, index: number, group: Page[]): PageDrawing => {
    const sheet = printedPageSheet(book, page)
    if (group.length === 1) return describePage(book, page, fonts, sheet)
    const fold = index === 0 ? { right: 0 } : { left: 0 }
    return describePage(book, page, fonts, { ...sheet, bleed: { ...sheet.bleed, ...fold } })
  }
  return {
    count: groups.length,
    at: (index) => leafOf((groups[index] ?? []).map(describe), cropMarks),
  }
}

export function coverLeaves(book: Book, fonts: Fonts): Leaves | null {
  const sheet = printedCoverSheet(book)
  if (!sheet) return null
  const { cropMarks } = book.spec.profile
  return {
    count: 1,
    at: () => leafOf([describePage(book, book.cover, fonts, sheet)], cropMarks),
  }
}

export const colorsOf = (drawings: PageDrawing[]): Color[] =>
  drawings
    .flatMap(printedItems)
    .flatMap((item) => {
      if (item.kind === 'shape') return [item.fill, item.stroke?.color]
      if (item.kind !== 'text') return []
      return item.lines.flatMap(({ runs, underlines }) =>
        [...runs, ...underlines].map(({ color }) => color),
      )
    })
    .filter((color) => !!color)
