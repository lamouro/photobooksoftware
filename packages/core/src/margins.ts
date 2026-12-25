import type { Book, BookSpec, Box, Page } from './book.ts'
import { isTrade } from './limits.ts'
import { sideOf } from './sheet.ts'
import { toPoints } from './units.ts'

const foldMargins: [upTo: number, inches: number][] = [
  [150, 0.375],
  [300, 0.5],
  [500, 0.625],
]
const textMargins = {
  outside: toPoints(0.5, 'in'),
  upright: toPoints(0.75, 'in'),
  extraInside: toPoints(0.25, 'in'),
}

function inFold({ size, profile }: BookSpec, pages: number): number {
  if (!isTrade(size)) return profile.safeMargin
  const [, margin] = foldMargins.find(([upTo]) => pages <= upTo) ?? foldMargins.at(-1)!
  return Math.max(profile.safeMargin, toPoints(margin, 'in'))
}

export const insideMargin = ({ spec, pages }: Pick<Book, 'spec' | 'pages'>): number =>
  inFold(spec, pages.length)

export function textArea(book: Book, page: Page, pageCount = book.pages.length): Box {
  const { trim, profile } = book.spec
  const inside = inFold(book.spec, pageCount) + textMargins.extraInside
  const outside = Math.max(textMargins.outside, profile.safeMargin)
  const upright = Math.max(textMargins.upright, profile.safeMargin)
  return {
    x: sideOf(book, page) === 'right' ? inside : outside,
    y: upright,
    width: trim.width - inside - outside,
    height: trim.height - 2 * upright,
  }
}
