import type { Book, Box, Page, Side } from './book.ts'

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
  book.pages.findIndex(({ id }) => id === page.id) % 2 === 0 ? 'right' : 'left'

export function pageSheet(book: Book, page: Page): Sheet {
  if (page.kind === 'cover') throw new Error('The cover needs its own measured sheet')
  const { trim, profile } = book.spec
  const { top, bottom, inside, outside } = profile.bleed
  const [left, right] = sideOf(book, page) === 'right' ? [inside, outside] : [outside, inside]
  return { trim, bleed: { top, right, bottom, left } }
}
