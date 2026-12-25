import {
  type Book,
  type Box,
  daysOn,
  type Month,
  monthsFrom,
  type Notebook,
  type Page,
  type Paragraph,
  type ParagraphLook,
  type Sheet,
} from '@photobook/core'
import { type Fonts, layoutText, type TextFrame } from '@photobook/text'
import type { DrawingItem } from './drawing.ts'
import { identity, move, oval, type Path, rectangle } from './geometry.ts'

const hairline = 0.5
const dotSize = 1.2
const calendarLines = 1.3
const headerHeight = 30
const labelHeight = 14
const weekdayStart = Date.UTC(2024, 0, 1)

const named = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' })
  return (date: string | number) => format.format(new Date(date))
}
const monthName = named({ month: 'long' })
const monthAndYear = named({ month: 'long', year: 'numeric' })
const wholeDate = named({ dateStyle: 'full' })
const weekdayName = named({ weekday: 'long' })
const weekdayLetter = named({ weekday: 'narrow' })

const weekdays = Array.from({ length: 7 }, (_, day) => weekdayStart + day * 86_400_000)

const stops = (from: number, to: number, spacing: number): number[] =>
  Array.from(
    { length: Math.max(0, Math.floor((to - from) / spacing + 1e-6)) },
    (_, index) => from + (index + 1) * spacing,
  )

const right = ({ x, width }: Box) => x + width
const bottom = ({ y, height }: Box) => y + height

const across = (area: Box, rows: number[]): Path =>
  rows.flatMap((y): Path => [
    ['M', area.x, y],
    ['L', right(area), y],
  ])

const rules = (area: Box, spacing: number): Path =>
  across(area, stops(area.y, bottom(area), spacing))

function squares(area: Box, spacing: number) {
  const [columns, rows] = [area.width, area.height].map((size) =>
    Math.max(1, Math.floor(size / spacing + 1e-6)),
  ) as [number, number]
  const x = area.x + (area.width - columns * spacing) / 2
  const y = area.y + (area.height - rows * spacing) / 2
  const at = (from: number, count: number) =>
    Array.from({ length: count + 1 }, (_, index) => from + index * spacing)
  return { xs: at(x, columns), ys: at(y, rows) }
}

function dots(area: Box, spacing: number): Path {
  const { xs, ys } = squares(area, spacing)
  return xs.flatMap((x) =>
    ys.flatMap((y) =>
      oval({ x: x - dotSize / 2, y: y - dotSize / 2, width: dotSize, height: dotSize }),
    ),
  )
}

function grid(area: Box, spacing: number): Path {
  const { xs, ys } = squares(area, spacing)
  const [left, end] = [xs[0] ?? 0, xs.at(-1) ?? 0]
  const [top, low] = [ys[0] ?? 0, ys.at(-1) ?? 0]
  return [
    ...across({ x: left, y: 0, width: end - left, height: 0 }, ys),
    ...xs.flatMap((x): Path => [
      ['M', x, top],
      ['L', x, low],
    ]),
  ]
}

const below = (area: Box, by: number): Box => ({
  ...area,
  y: area.y + by,
  height: Math.max(0, area.height - by),
})

const titleOf = (days: string[]): string => {
  const [first = '', last = ''] = [days[0], days.at(-1)]
  return first.slice(0, 7) === last.slice(0, 7)
    ? monthAndYear(first)
    : `${first.slice(0, 4) === last.slice(0, 4) ? monthName(first) : monthAndYear(first)} – ${monthAndYear(last)}`
}

const dayLabel = (date: string) => `${weekdayName(date)} ${Number(date.slice(8))}`

export function notebookItems(
  book: Book,
  page: Page,
  trim: Sheet['trim'],
  fonts: Fonts,
): DrawingItem[] {
  const { notebook } = book
  if (!notebook || page.kind !== 'page' || notebook.design === 'blank') return []
  const { design, spacing, color, startsOn } = notebook
  const index = book.pages.findIndex(({ id }) => id === page.id)
  const area = writingArea(book, notebook, trim)
  const placed = { kind: 'shape' as const, objectId: null, matrix: identity }

  const draw = (path: Path, width = hairline): DrawingItem[] =>
    path.length ? [{ ...placed, path, fill: null, stroke: { color, width } }] : []
  const write = (
    lines: string[],
    { x, y, width, height }: Box,
    size: number,
    look: Partial<ParagraphLook> = {},
  ): DrawingItem[] => {
    const frame: TextFrame = {
      width,
      height,
      inset: 0,
      columns: 1,
      columnGap: 0,
      verticalAlign: 'top',
    }
    const paragraphs = lines.map((text): Paragraph => ({
      styleId: book.pageNumbers.styleId,
      look: { align: 'left', lineSpacing: calendarLines, spaceBefore: 0, spaceAfter: 0, ...look },
      runs: [{ text, look: { size } }],
    }))
    const layout = layoutText({ id: '', paragraphs }, book.styles, frame, fonts, {})
    return [{ kind: 'text', objectId: null, matrix: move(x, y), frame, ...layout }]
  }

  const calendar = (months: Month[]): DrawingItem[] => {
    const inner = below(area, headerHeight)
    const [width, height] = [inner.width / 3, inner.height / Math.ceil(months.length / 3)]
    const [first, last] = [months[0], months.at(-1)]
    const title = first?.year === last?.year ? `${first?.year}` : `${first?.year} – ${last?.year}`
    const size = Math.min(8, width / 16, (height - 16) / (7 * calendarLines))
    return [
      ...write([title], area, 18),
      ...months.flatMap(({ year, month, days, startsAt }, at) => {
        const x = inner.x + (at % 3) * width
        const y = inner.y + Math.floor(at / 3) * height
        const cell = (width - 12) / 7
        return [
          ...write([monthName(Date.UTC(year, month, 1))], { x, y, width, height: labelHeight }, 9),
          ...weekdays.flatMap((weekday, column) => {
            const numbers = Array.from({ length: 6 }, (_, week) => {
              const day = week * 7 + column - startsAt + 1
              return day >= 1 && day <= days ? `${day}` : ' '
            })
            const box = { x: x + column * cell, y: y + 16, width: cell, height: height - 16 }
            return write([weekdayLetter(weekday), ...numbers], box, size, { align: 'center' })
          }),
        ]
      }),
    ]
  }

  const week = (): DrawingItem[] => {
    const dates = startsOn ? daysOn(notebook, index) : []
    if (startsOn && !dates.length) return draw(rules(area, spacing))
    const names = dates.length
      ? dates.map(dayLabel)
      : (index % 2 ? weekdays.slice(0, 3) : weekdays.slice(3)).map(weekdayName)
    const inner = below(area, headerHeight)
    const height = inner.height / names.length
    return [
      ...(dates.length ? write([titleOf(dates)], area, 16) : []),
      ...names.flatMap((name, at) => {
        const block = { ...inner, y: inner.y + at * height, height: height - 6 }
        return [
          ...draw(across(block, [block.y]), 1),
          ...write([name], { ...block, y: block.y + 4, height: labelHeight }, 9),
          ...draw(rules(below(block, 4 + labelHeight), spacing)),
        ]
      }),
    ]
  }

  const diary = (): DrawingItem[] => {
    const [date] = daysOn(notebook, index)
    if (startsOn && !date) return draw(rules(area, spacing))
    const inner = below(area, headerHeight)
    const photo = { ...inner, height: inner.height * 0.5 }
    return [
      ...(date ? write([wholeDate(date)], area, 14) : draw(across(area, [area.y + 18]))),
      ...draw(rectangle(photo), 1),
      ...draw(rules(below(inner, photo.height), spacing)),
    ]
  }

  if (design === 'lined') return draw(rules(area, spacing))
  if (design === 'grid') return draw(grid(area, spacing))
  if (design === 'dotted') {
    return [{ ...placed, path: dots(area, spacing), fill: color, stroke: null }]
  }
  if (design === 'diary') return diary()
  if (index > 0) return week()
  return startsOn ? calendar(monthsFrom(startsOn)) : draw(rules(area, spacing))
}

function writingArea({ spec }: Book, { margin }: Notebook, trim: Sheet['trim']): Box {
  const inset = Math.min(Math.max(margin, spec.profile.safeMargin), trim.width / 3, trim.height / 3)
  return { x: inset, y: inset, width: trim.width - 2 * inset, height: trim.height - 2 * inset }
}
