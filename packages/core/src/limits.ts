import type { Book, BookSpec, NotebookSizeId, SizeId, TradeSizeId } from './book.ts'

export const isTrade = (size: SizeId): size is TradeSizeId => size.startsWith('trade-')
export const isNotebook = (size: SizeId): size is NotebookSizeId => size.startsWith('notebook-')

const paperLimits = { standard: 440, premium: 240, layflat: 110 }
const tradeLimits = { least: 24, most: 480, reason: 'A trade book holds up to 480 pages' }
const magazineLimits = { least: 24, most: 240, reason: 'A magazine holds up to 240 pages' }
const notebookLimits = { least: 72, most: 480, reason: 'A notebook holds up to 480 pages' }
const wallLimits = { least: 1, most: 1, reason: 'Wall art is one page' }
const usualMagazineStep = 4

export function pageLimits({ size, cover, paper }: Pick<BookSpec, 'size' | 'cover' | 'paper'>): {
  least: number
  most: number
  reason: string
} {
  if (size === 'wall') return wallLimits
  if (size === 'magazine') return magazineLimits
  if (isTrade(size)) return tradeLimits
  if (isNotebook(size)) return notebookLimits
  const kind = cover === 'layflat' ? 'layflat' : paper
  const small = size === '5x5'
  const most = small ? 80 : paperLimits[kind]
  const holder = small
    ? 'A 5 × 5 in book'
    : `${kind.replace(/^./, (letter) => letter.toUpperCase())} paper`
  return { least: 20, most, reason: `${holder} holds up to ${most} pages` }
}

export function pageStep({ size, profile }: BookSpec): number {
  if (size !== 'magazine') return size === 'wall' ? 1 : 2
  const { magazineStep = usualMagazineStep } = profile
  return magazineStep % 2 ? magazineStep * 2 : magazineStep
}

export const inSteps = (spec: BookSpec, pages: number): number => {
  const step = pageStep(spec)
  return Math.ceil(pages / step) * step
}

export const pagesToAdd = ({ spec, pages }: Book, wanted: number): number =>
  inSteps(spec, pages.length + wanted) - pages.length

export function pagesProblem({ spec, pages }: Book): string | null {
  const { least, most, reason } = pageLimits(spec)
  if (pages.length > most) return reason
  if (pages.length < least) return `A book needs at least ${least} pages`
  return pages.length % 2 && spec.size !== 'wall' ? 'Pages are added and deleted in pairs' : null
}

export function pageCountProblem(book: Book): string | null {
  const missing = pagesToAdd(book, 0)
  return (
    pagesProblem(book) ??
    (missing
      ? `This printer makes magazines in steps of ${pageStep(book.spec)} pages. Add ${missing} pages or delete ${pageStep(book.spec) - missing}.`
      : null)
  )
}
