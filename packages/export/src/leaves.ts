import {
  type Book,
  type Box,
  type Color,
  type Page,
  bleedBox,
  coverGeometry,
  printedPageSheet,
  hasCropMarks,
  printedCoverSheet,
} from '@photobook/core'
import { describePage, type PageDrawing, printedItems } from '@photobook/render'
import type { Fonts } from '@photobook/text'
import type { HomeLayout, PageRange } from './messages.ts'
import { homeSheets } from './sheets.ts'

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

export function pagesIn({ pages }: Book, range: PageRange | null): Page[] {
  return range ? pages.slice(range.from - 1, range.to) : pages
}

function inGroups(book: Book, range: PageRange | null, spreads: boolean): Page[][] {
  const groups: Page[][] = []
  for (const page of pagesIn(book, range)) {
    const previous = groups.at(-1)
    if (spreads && previous && book.pages.indexOf(page) % 2 === 0) previous.push(page)
    else groups.push([page])
  }
  return groups
}

export function pageLeaves(book: Book, fonts: Fonts, range: PageRange | null = null): Leaves {
  const { profile } = book.spec
  const groups = inGroups(book, range, profile.spreads)
  const describe = (page: Page, index: number, group: Page[]): PageDrawing => {
    const sheet = printedPageSheet(book, page)
    if (group.length === 1) return describePage(book, page, fonts, sheet)
    const fold = index === 0 ? { right: 0 } : { left: 0 }
    return describePage(book, page, fonts, { ...sheet, bleed: { ...sheet.bleed, ...fold } })
  }
  return {
    count: groups.length,
    at: (index) => leafOf((groups[index] ?? []).map(describe), hasCropMarks(profile)),
  }
}

const uncut = { top: 0, right: 0, bottom: 0, left: 0 }

function trimmedLeaf(drawings: PageDrawing[]): Leaf {
  const leaf = leafOf(
    drawings.map((drawing) => ({ ...drawing, bleed: uncut })),
    false,
  )
  return {
    ...leaf,
    parts: leaf.parts.map((part, index) => ({ ...part, drawing: drawings[index] ?? part.drawing })),
  }
}

function describeTrimmed(book: Book, page: Page | null, fonts: Fonts): PageDrawing {
  if (page) return describePage(book, page, fonts)
  return { pageId: '', trim: book.spec.trim, bleed: uncut, items: [] }
}

export type NamedLeaves = Leaves & { names: string[] }

export function trimmedLeaves(
  book: Book,
  fonts: Fonts,
  { range, spreads }: { range: PageRange | null; spreads: boolean },
): NamedLeaves {
  const groups = inGroups(book, range, spreads)
  const digits = String(book.pages.length).length
  const names = groups.map((pages) => {
    const numbers = pages.map((page) => String(book.pages.indexOf(page) + 1).padStart(digits, '0'))
    return `${pages.length > 1 ? 'Pages' : 'Page'} ${numbers.join('-')}`
  })
  const first = range ? 0 : 1
  return {
    names: range ? names : ['Cover', ...names],
    count: groups.length + first,
    at: (index) =>
      index < first
        ? trimmedLeaf([describePage(book, book.cover, fonts, coverGeometry(book).sheet)])
        : trimmedLeaf(
            (groups[index - first] ?? []).map((page) => describeTrimmed(book, page, fonts)),
          ),
  }
}

export function homeLeaves(
  book: Book,
  fonts: Fonts,
  range: PageRange | null,
  layout: HomeLayout,
): Leaves {
  const sheets = homeSheets(pagesIn(book, range), layout)
  return {
    count: sheets.length,
    at: (index) =>
      trimmedLeaf((sheets[index] ?? []).map((page) => describeTrimmed(book, page, fonts))),
  }
}

export function coverLeaves(book: Book, fonts: Fonts): Leaves | null {
  const sheet = printedCoverSheet(book)
  if (!sheet) return null
  return {
    count: 1,
    at: () =>
      leafOf([describePage(book, book.cover, fonts, sheet)], hasCropMarks(book.spec.profile)),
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
