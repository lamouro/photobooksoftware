const days = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

function dayText(value: string | null): string {
  const date = new Date(`${value?.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? '' : days.format(date)
}

export function periodText({ from, to }: { from: string | null; to: string | null }): string {
  const ends = [dayText(from), dayText(to)].filter(Boolean)
  return [...new Set(ends)].join(' to ')
}

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []

export function isKnown(mention: string, facts: string[]): boolean {
  const known = new Set(facts.flatMap(wordsOf))
  return wordsOf(mention).every((word) => known.has(word))
}
