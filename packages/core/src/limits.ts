import type { Book, BookSpec } from './book.ts'

const paperLimits = { standard: 440, premium: 240, layflat: 110 }
const magazineLimits = { least: 24, most: 240, reason: 'A magazine holds up to 240 pages' }
const notebookLimits = { least: 72, most: 480, reason: 'A notebook holds up to 480 pages' }
const wallLimits = { least: 1, most: 1, reason: 'Wall art is one page' }
const magazineStep = 4

export const isNotebook = ({ size }: Pick<BookSpec, 'size'>): boolean => size.startsWith('notebook')

export function pageLimits({ size, cover, paper }: Pick<BookSpec, 'size' | 'cover' | 'paper'>): {
  least: number
  most: number
  reason: string
} {
  if (size === 'wall') return wallLimits
  if (size === 'magazine') return magazineLimits
  if (isNotebook({ size })) return notebookLimits
  const kind = cover === 'layflat' ? 'layflat' : paper
  const small = size === '5x5'
  const most = small ? 80 : paperLimits[kind]
  const holder = small
    ? 'A 5 × 5 in book'
    : `${kind.replace(/^./, (letter) => letter.toUpperCase())} paper`
  return { least: 20, most, reason: `${holder} holds up to ${most} pages` }
}

export const pageStep = ({ size, profile }: BookSpec): number =>
  size === 'wall' ? 1 : size === 'magazine' ? (profile.magazineStep ?? magazineStep) : 2

export const inSteps = (spec: BookSpec, pages: number): number => {
  const step = pageStep(spec)
  return Math.ceil(pages / step) * step
}

export function pagesProblem({ spec, pages }: Book): string | null {
  const { least, most, reason } = pageLimits(spec)
  if (pages.length > most) return reason
  if (pages.length < least) return `A book needs at least ${least} pages`
  return pages.length % 2 && spec.size !== 'wall' ? 'Pages are added and deleted in pairs' : null
}

export function pageCountProblem(book: Book): string | null {
  const missing = inSteps(book.spec, book.pages.length) - book.pages.length
  return (
    pagesProblem(book) ??
    (missing
      ? `This printer makes magazines in steps of ${pageStep(book.spec)} pages. Add ${missing} pages or delete ${pageStep(book.spec) - missing}.`
      : null)
  )
}
