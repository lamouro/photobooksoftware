const days = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

function dayText(value: string | null): string {
  const date = new Date(`${value?.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? '' : days.format(date)
}

export function periodText({ from, to }: { from: string | null; to: string | null }): string {
  const ends = [dayText(from), dayText(to)].filter(Boolean)
  return [...new Set(ends)].join(' to ')
}

const phrasesOf = (text: string): string[][] =>
  text
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}\s'’-]+/u)
    .map((phrase) => phrase.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])

const isNumber = (word: string) => /\p{N}/u.test(word)
const nameIn = (words: string[]) =>
  ` ${words
    .filter((word) => !isNumber(word))
    .map((word) => `${word} `)
    .join('')}`

export function isKnown(mention: string, facts: string[]): boolean {
  const known = facts.flatMap(phrasesOf)
  const names = known.map(nameIn)
  const numbers = new Set(known.flat().filter(isNumber))
  return phrasesOf(mention).every(
    (words) =>
      words.every((word) => !isNumber(word) || numbers.has(word)) &&
      names.some((name) => name.includes(nameIn(words))),
  )
}
