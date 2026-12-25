import { expect, test } from 'vitest'
import {
  applyCommands,
  type Book,
  createBook,
  daysOn,
  fillYear,
  includedProfiles,
  isBook,
  makeSpec,
  monthsFrom,
  type Notebook,
  otherSizes,
  pageCountProblem,
  pagesForYear,
  type SizeId,
} from '../src/index.ts'

const make = (size: SizeId = 'notebook-6x9'): Book =>
  createBook(
    makeSpec({ size, cover: 'softcover', paper: 'standard', profile: includedProfiles[0]! }),
  )
const paper = (values: Partial<Notebook>): Notebook => ({ ...make().notebook!, ...values })

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
const monthDays = (year: number) => [
  31,
  isLeap(year) ? 29 : 28,
  31,
  30,
  31,
  30,
  31,
  31,
  30,
  31,
  30,
  31,
]
const pad = (value: number) => String(value).padStart(2, '0')

function yearAfter(startsOn: string): string[] {
  const [year = 0, month = 0, day = 0] = startsOn.split('-').map(Number)
  const all = [year, year + 1].flatMap((each) =>
    monthDays(each).flatMap((count, index) =>
      Array.from({ length: count }, (_, at) => `${each}-${pad(index + 1)}-${pad(at + 1)}`),
    ),
  )
  const end = `${year + 1}-${pad(month)}-${pad(day)}`
  return all.filter((date) => date >= startsOn && date < end)
}

const starts = [
  '2027-01-01',
  '2028-01-01',
  '2027-03-01',
  '2028-02-29',
  '2028-02-28',
  '2028-03-01',
  '2100-01-01',
  '2000-01-01',
  '2029-01-01',
  '2023-01-01',
  '2027-09-06',
  '2028-12-31',
]

test('years have the days they should', () => {
  expect(yearAfter('2028-01-01')).toHaveLength(366)
  expect(yearAfter('2027-03-01')).toHaveLength(366)
  expect(yearAfter('2028-02-29')).toHaveLength(366)
  expect(yearAfter('2100-01-01')).toHaveLength(365)
  expect(yearAfter('2000-01-01')).toHaveLength(366)
})

test.each(starts)(
  'a week planner from %s holds every day of the year once, in order',
  (startsOn) => {
    const notebook = paper({ design: 'week', startsOn })
    const pages = Array.from({ length: pagesForYear(notebook) }, (_, index) =>
      daysOn(notebook, index),
    )
    const all = pages.flat()
    expect(all).toEqual([...new Set(all)].toSorted())
    const wanted = yearAfter(startsOn)
    expect(all.filter((date) => date >= startsOn && date <= wanted.at(-1)!)).toEqual(wanted)
    for (const [index, days] of pages.entries()) {
      const weekdays = days.map((date) => new Date(`${date}T00:00:00Z`).getUTCDay())
      if (days.length) expect(weekdays).toEqual(index % 2 ? [1, 2, 3] : [4, 5, 6, 0])
    }
    expect(pages[0]).toEqual([])
    expect(daysOn(notebook, pages.length + 2)).toEqual([])
  },
)

test.each(starts)('a diary from %s has one page a day', (startsOn) => {
  const notebook = paper({ design: 'diary', startsOn })
  const pages = pagesForYear(notebook)
  const days = Array.from({ length: pages }, (_, index) => daysOn(notebook, index)).flat()
  expect(days).toEqual(yearAfter(startsOn))
  expect(pages).toBe(366)
})

test.each(starts)('the calendar from %s starts each month on the right weekday', (startsOn) => {
  const months = monthsFrom(startsOn)
  const shown = new Set(months.map(({ year, month }) => `${year}-${pad(month + 1)}`))
  expect([...shown]).toEqual([...new Set(yearAfter(startsOn).map((day) => day.slice(0, 7)))])
  for (const { year, month, days, startsAt } of months) {
    expect(days).toBe(monthDays(year)[month])
    const first = new Date(`${year}-${pad(month + 1)}-01T00:00:00Z`).getUTCDay()
    expect(startsAt).toBe((first + 6) % 7)
  }
})

test('a year of pages is added once, as empty pages', () => {
  const book = make()
  const notebook = paper({ design: 'week', startsOn: '2028-01-01' })
  const next = applyCommands(book, [
    { type: 'changeBook', values: { notebook } },
    ...fillYear(book, notebook),
  ])
  expect(next.pages).toHaveLength(pagesForYear(notebook))
  expect(next.pages.every(({ objects }) => objects.length === 0)).toBe(true)
  expect(isBook(JSON.parse(JSON.stringify(next)))).toBe(true)
  expect(pageCountProblem(next)).toBeNull()
  expect(fillYear(next, notebook)).toEqual([])
})

test.each(['2027-02-29', '2027-2-1', '', '2027-13-01'])(
  '%s is not a day a planner starts on',
  (startsOn) => {
    expect(isBook({ ...make(), notebook: paper({ startsOn }) })).toBe(false)
  },
)

test('notebooks hold 72 to 480 pages in three sizes', () => {
  const sizes = otherSizes.filter(({ id }) => id.startsWith('notebook'))
  expect(sizes.map(({ trim }) => [trim.width / 72, trim.height / 72])).toEqual([
    [5, 8],
    [6, 9],
    [8, 10],
  ])
  for (const { id } of sizes) expect(make(id).pages).toHaveLength(72)
})
