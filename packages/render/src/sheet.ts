import type { Book, Edges, Page, Side } from '@photobook/core'
import type { Sheet } from './drawing.ts'

export const sideOf = (book: Book, page: Page): Side =>
  book.pages.findIndex(({ id }) => id === page.id) % 2 === 0 ? 'right' : 'left'

const sheetFor = (book: Book, page: Page, { top, bottom, inside, outside }: Edges): Sheet => {
  const [left, right] = sideOf(book, page) === 'right' ? [inside, outside] : [outside, inside]
  return { trim: book.spec.trim, bleed: { top, right, bottom, left } }
}

export function pageSheet(book: Book, page: Page): Sheet {
  if (page.kind === 'cover') throw new Error('The cover needs its own measured sheet')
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

export function coverSheet({ spec }: Book): Sheet | null {
  const { exportedCover, coverWrap, bleed } = spec.profile
  if (!exportedCover) return null
  const edge = coverWrap ?? bleed.outside
  const { width, height } = exportedCover
  if (width <= 2 * edge || height <= 2 * edge) {
    throw new Error('The exported cover is smaller than its bleed')
  }
  return {
    trim: { width: width - 2 * edge, height: height - 2 * edge },
    bleed: { top: edge, right: edge, bottom: edge, left: edge },
  }
}
