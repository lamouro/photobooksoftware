import {
  type Book,
  type Box,
  type Color,
  type Page,
  bleedBox,
  coverGeometry,
  printedPageSheet,
  printedCoverSheet,
  type Sheet,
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
  const { spreads, cropMarks } = book.spec.profile
  const groups = inGroups(book, range, spreads)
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

const leavesOf = (leaves: { name: string; at: () => Leaf }[]): NamedLeaves => ({
  names: leaves.map(({ name }) => name),
  count: leaves.length,
  at: (index) => {
    const leaf = leaves[index]
    if (!leaf) throw new Error('There is no such page')
    return leaf.at()
  },
})

function insideLeaves(book: Book, fonts: Fonts, range: PageRange | null) {
  const { front, back } = (!range && book.insideCovers) || {}
  const leafFor = (page: Page) => () => trimmedLeaf([describeTrimmed(book, page, fonts)])
  return {
    front: front ? [{ page: front, name: 'Inside front cover', at: leafFor(front) }] : [],
    back: back ? [{ page: back, name: 'Inside back cover', at: leafFor(back) }] : [],
  }
}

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
  const { front, back } = insideLeaves(book, fonts, range)
  const wholeCover = () =>
    trimmedLeaf([describePage(book, book.cover, fonts, coverGeometry(book).sheet)])
  const leaves = [
    ...(range ? [] : [{ name: 'Cover', at: wholeCover }]),
    ...front,
    ...groups.map((pages, index) => ({
      name: names[index] ?? '',
      at: () => trimmedLeaf(pages.map((page) => describeTrimmed(book, page, fonts))),
    })),
    ...back,
  ]
  return leavesOf(leaves)
}

export type EbookLeaves = Leaves & {
  pages: { pageId: string; name: string; side: string }[]
}

export function ebookLeaves(book: Book, fonts: Fonts, range: PageRange | null): EbookLeaves {
  const { sheet, panels } = coverGeometry(book)
  const panelLeaf = (panel: Box) => (): Leaf => {
    const { width, height } = panel
    const whole = { x: 0, y: 0, width, height }
    const drawing = describePage(book, book.cover, fonts, sheet)
    const parts = [{ drawing, x: 0 - panel.x, y: 0 - panel.y, area: panel }]
    return { width, height, trim: whole, bleed: whole, marks: false, parts }
  }
  const outside = (name: string, panel: Box) =>
    range ? [] : [{ pageId: '', name, side: 'rendition:page-spread-center', at: panelLeaf(panel) }]
  const inside = insideLeaves(book, fonts, range)
  const inner = homeLeaves(book, fonts, range, 'fit')
  const pages = [
    ...outside('Cover', panels.front),
    ...inside.front.map((each) => ({ ...each, pageId: each.page.id, side: 'page-spread-left' })),
    ...pagesIn(book, range).map((page, index) => ({
      pageId: page.id,
      name: `Page ${page.order + 1}`,
      side: page.order % 2 ? 'page-spread-left' : 'page-spread-right',
      at: () => inner.at(index),
    })),
    ...inside.back.map((each) => ({ ...each, pageId: each.page.id, side: 'page-spread-right' })),
    ...outside('Back cover', panels.back),
  ]
  return {
    ...leavesOf(pages),
    pages: pages.map(({ pageId, name, side }) => ({ pageId, name, side })),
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

function insideOfCover(book: Book, sheet: Sheet, fonts: Fonts): Leaf | null {
  if (!book.insideCovers) return null
  const { front, back } = book.insideCovers
  const { trim } = book.spec
  const { panels } = coverGeometry(book)
  const { cropMarks } = book.spec.profile
  const empty = leafOf([{ pageId: '', ...sheet, items: [] }], cropMarks)
  const below = sheet.bleed.bottom + Math.max(0, sheet.trim.height - trim.height)
  const partFor = (page: Page, x: number, room: number, bleed: Partial<Sheet['bleed']>): Part => {
    const spare = Math.max(0, room - trim.width)
    const edges = { top: sheet.bleed.top, bottom: below, left: spare, right: spare, ...bleed }
    const drawing = describePage(book, page, fonts, { trim, bleed: edges })
    return { drawing, x: empty.trim.x + x, y: empty.trim.y, area: bleedBox(drawing) }
  }
  return {
    ...empty,
    parts: [
      partFor(front, 0, panels.back.width, { left: sheet.bleed.left }),
      partFor(back, sheet.trim.width - trim.width, panels.front.width, {
        right: sheet.bleed.right,
      }),
    ],
  }
}

export function coverLeaves(book: Book, fonts: Fonts): Leaves | null {
  const sheet = printedCoverSheet(book)
  if (!sheet) return null
  const { cropMarks } = book.spec.profile
  const outside = () => leafOf([describePage(book, book.cover, fonts, sheet)], cropMarks)
  return {
    count: book.insideCovers ? 2 : 1,
    at: (index) => (index && insideOfCover(book, sheet, fonts)) || outside(),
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
