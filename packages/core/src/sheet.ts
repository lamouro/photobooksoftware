import type { Book, Box, Edges, Page, Side, Wall } from './book.ts'

export type Sheet = {
  trim: { width: number; height: number }
  bleed: { top: number; right: number; bottom: number; left: number }
}

export const bleedBox = ({ trim, bleed }: Sheet): Box => ({
  x: 0 - bleed.left,
  y: 0 - bleed.top,
  width: trim.width + bleed.left + bleed.right,
  height: trim.height + bleed.top + bleed.bottom,
})

export const sideOf = (book: Book, page: Page): Side =>
  book.insideCovers?.back.id === page.id ||
  book.pages.findIndex(({ id }) => id === page.id) % 2 === 0
    ? 'right'
    : 'left'

const sheetFor = (book: Book, page: Page, { top, bottom, inside, outside }: Edges): Sheet => {
  const [left, right] = sideOf(book, page) === 'right' ? [inside, outside] : [outside, inside]
  return { trim: book.spec.trim, bleed: { top, right, bottom, left } }
}

const evenly = (by: number) => ({ top: by, right: by, bottom: by, left: by })

export function wallSheet({ spec }: Book, { edge, depth, turn }: Wall): Sheet {
  return {
    trim: spec.trim,
    bleed: evenly(edge === 'none' ? spec.profile.bleed.outside : depth + turn),
  }
}

export function pageSheet(book: Book, page: Page): Sheet {
  if (page.kind === 'cover') throw new Error('The cover needs its own measured sheet')
  if (book.wall) {
    const sheet = wallSheet(book, book.wall)
    const isDrawn = book.wall.edge === 'wrap' || book.wall.edge === 'none'
    return isDrawn ? sheet : { ...sheet, bleed: evenly(0) }
  }
  return sheetFor(book, page, book.spec.profile.bleed)
}

export function printedPageSheet(book: Book, page: Page): Sheet {
  const { trim, profile } = book.spec
  const { bleed, exportedPage } = profile
  if (!exportedPage) return pageSheet(book, page)
  const outside = exportedPage.width - trim.width - bleed.inside
  const upright = exportedPage.height - trim.height
  if (outside < 0 || upright < 0) {
    throw new Error('The exported page is smaller than the trimmed page')
  }
  const planned = bleed.top + bleed.bottom
  const top = upright * (planned ? bleed.top / planned : 0.5)
  return sheetFor(book, page, { top, bottom: upright - top, inside: bleed.inside, outside })
}
