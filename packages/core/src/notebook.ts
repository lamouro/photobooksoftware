import type { Book, Notebook } from './book.ts'
import type { Command } from './commands.ts'
import { blankPages } from './create.ts'
import { pageLimits } from './limits.ts'
import { toPoints } from './units.ts'

export const startingNotebook = (): Notebook => ({
  design: 'lined',
  spacing: toPoints(9 / 32, 'in'),
  margin: toPoints(0.5, 'in'),
  color: { space: 'cmyk', c: 0, m: 0, y: 0, k: 35 },
  startsOn: null,
})

const dayLength = 86_400_000
const daysOnLeft = 3
const isoDate = (day: number) => new Date(day * dayLength).toISOString().slice(0, 10)
const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayLength
const weekdayOf = (day: number) => (new Date(day * dayLength).getUTCDay() + 6) % 7

function yearFrom(startsOn: string): { first: number; last: number } {
  const start = new Date(`${startsOn}T00:00:00Z`)
  const next = Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate())
  return { first: dayOf(startsOn), last: next / dayLength - 1 }
}

export function daysOn({ design, startsOn }: Notebook, index: number): string[] {
  if (!startsOn) return []
  const { first, last } = yearFrom(startsOn)
  if (design === 'diary') return first + index > last ? [] : [isoDate(first + index)]
  if (design !== 'week' || index < 1) return []
  const isLeft = index % 2 === 1
  const monday = first - weekdayOf(first) + 7 * Math.floor((index - 1) / 2)
  if (monday > last) return []
  const from = monday + (isLeft ? 0 : daysOnLeft)
  return Array.from({ length: isLeft ? daysOnLeft : 7 - daysOnLeft }, (_, day) =>
    isoDate(from + day),
  )
}

export type Month = { year: number; month: number; days: number; startsAt: number }

export function monthsFrom(startsOn: string): Month[] {
  const start = new Date(`${startsOn}T00:00:00Z`)
  const count = start.getUTCDate() === 1 ? 12 : 13
  return Array.from({ length: count }, (_, index) => {
    const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1))
    const [year, month] = [first.getUTCFullYear(), first.getUTCMonth()]
    return {
      year,
      month,
      days: new Date(Date.UTC(year, month + 1, 0)).getUTCDate(),
      startsAt: weekdayOf(first.getTime() / dayLength),
    }
  })
}

export function pagesForYear({ design, startsOn }: Notebook): number {
  if (!startsOn || (design !== 'week' && design !== 'diary')) return 0
  const { first, last } = yearFrom(startsOn)
  const pages =
    design === 'diary'
      ? last - first + 1
      : 1 + 2 * Math.ceil((last - first + 1 + weekdayOf(first)) / 7)
  return 2 * Math.ceil(pages / 2)
}

export function fillYear(book: Book, notebook: Notebook): Command[] {
  const wanted = Math.min(pagesForYear(notebook), pageLimits(book.spec).most)
  const missing = Math.max(0, wanted - book.pages.length)
  return missing
    ? [
        {
          type: 'addPages',
          at: book.pages.length,
          pages: blankPages(missing),
        },
      ]
    : []
}
