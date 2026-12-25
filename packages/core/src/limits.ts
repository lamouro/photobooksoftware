import type { Book, BookSpec } from './book.ts'

const paperLimits = { standard: 440, premium: 240, layflat: 110 }

export function pageLimits({ size, cover, paper }: Pick<BookSpec, 'size' | 'cover' | 'paper'>): {
  least: number
  most: number
  reason: string
} {
  const kind = cover === 'layflat' ? 'layflat' : paper
  const small = size === '5x5'
  const most = small ? 80 : paperLimits[kind]
  const holder = small
    ? 'A 5 × 5 in book'
    : `${kind.replace(/^./, (letter) => letter.toUpperCase())} paper`
  return { least: 20, most, reason: `${holder} holds up to ${most} pages` }
}

export function pageCountProblem({ spec, pages }: Book): string | null {
  const { least, most, reason } = pageLimits(spec)
  if (pages.length > most) return reason
  if (pages.length < least) return `A book needs at least ${least} pages`
  return pages.length % 2 ? 'Pages are added and deleted in pairs' : null
}
