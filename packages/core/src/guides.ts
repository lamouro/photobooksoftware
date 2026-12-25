import type { Book, Guide, Guides } from './book.ts'
import type { Command } from './commands.ts'
import { pageLeft, pageUnder, type Spread, spreadPages, trimBox } from './spread.ts'
import type { Axis } from './snap.ts'

export type PlacedGuide = { pageId: string | null; index: number; axis: Axis; at: number }

export const startingGuides: Guides = {
  all: [],
  locked: false,
  grid: { shown: false, columns: 12, rows: 8, gap: 12, margin: 18 },
}

export const changeGuides = (book: Book, values: Partial<Guides>): Command => ({
  type: 'changeBook',
  values: { guides: { ...startingGuides, ...book.guides, ...values } },
})

export const guidesOn = (book: Book, spread: Spread): PlacedGuide[] =>
  spreadPages(spread).flatMap((page) => {
    const left = pageLeft(book, page)
    const placed =
      (pageId: string | null) =>
      ({ axis, at }: Guide, index: number): PlacedGuide => ({
        pageId,
        index,
        axis,
        at: axis === 'x' ? at + left : at,
      })
    return [
      ...(page.kind !== 'cover' ? (book.guides?.all ?? []) : []).map(placed(null)),
      ...(page.guides ?? []).map(placed(page.id)),
    ]
  })

export function addGuide(
  book: Book,
  spread: Spread,
  axis: Axis,
  at: number,
  everywhere: boolean,
): Command[] {
  const pages = axis === 'x' ? [pageUnder(spread, at)] : spreadPages(spread)
  const guide = (left: number): Guide => ({ axis, at: axis === 'x' ? at - left : at })
  const [page] = pages
  if (everywhere && page && page.kind !== 'cover') {
    return [changeGuides(book, { all: [...(book.guides?.all ?? []), guide(pageLeft(book, page))] })]
  }
  return pages.map((each) => ({
    type: 'changePage',
    pageId: each.id,
    values: { guides: [...(each.guides ?? []), guide(pageLeft(book, each))] },
  }))
}

export function removeGuide(
  book: Book,
  spread: Spread,
  { pageId, index, at }: PlacedGuide,
): Command[] {
  if (!pageId) return [changeGuides(book, { all: (book.guides?.all ?? []).toSpliced(index, 1) })]
  const guides = spreadPages(spread).find(({ id }) => id === pageId)?.guides ?? []
  const isAcross = guides[index]?.axis === 'y'
  return spreadPages(spread)
    .filter((page) => isAcross || page.id === pageId)
    .map((page) => ({
      type: 'changePage',
      pageId: page.id,
      values: {
        guides: (page.guides ?? []).filter((guide, place) =>
          isAcross ? guide.axis !== 'y' || guide.at !== at : place !== index,
        ),
      },
    }))
}

export function clearGuides(book: Book, spread: Spread): Command[] {
  return [
    changeGuides(book, { all: [] }),
    ...spreadPages(spread)
      .filter((page) => page.guides?.length)
      .map((page): Command => ({ type: 'changePage', pageId: page.id, values: { guides: [] } })),
  ]
}

export const isOverSpread = (book: Book, spread: Spread, axis: Axis, at: number): boolean =>
  spreadPages(spread).some((page) => {
    const { x, y, width, height } = trimBox(book, page)
    return axis === 'x' ? at >= x && at <= x + width : at >= y && at <= y + height
  })
