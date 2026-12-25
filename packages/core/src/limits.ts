import type { Book, BookSpec, SizeId, TradeSizeId } from './book.ts'

export const isTrade = (size: SizeId): size is TradeSizeId => size.startsWith('trade-')

const paperLimits = { standard: 440, premium: 240, layflat: 110 }

export function pageLimits({ size, cover, paper }: Pick<BookSpec, 'size' | 'cover' | 'paper'>): {
  least: number
  most: number
  reason: string
} {
  if (isTrade(size)) return { least: 24, most: 480, reason: 'A trade book holds up to 480 pages' }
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
