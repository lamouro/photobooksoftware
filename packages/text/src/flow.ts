import type { Id, Paragraph, Story, TextStyle } from '@photobook/core'
import type { Fonts } from './fonts.ts'
import { columnWidth, type FlowOptions, type TextFrame } from './layout.ts'
import { type Measured, measureParagraph, type Row, rowsOf } from './measure.ts'
import { type FieldValues, markerFor, resolveParagraph } from './resolve.ts'

export type Piece = {
  measured: Measured
  index: number
  row: Row
  column: number
  top: number
  fits: boolean
}
type Known = {
  style: TextStyle
  marker: string | null
  fonts: Fonts
  version: number
  measured: Measured
}

const tolerance = 0.001
const shortest = 3
const pictureDensity = 200 / 72
const headings = new Set(['title', 'subtitle', 'chapter', 'heading'])
const known = new WeakMap<Paragraph, Known>()

const hasField = ({ runs }: Paragraph) => runs.some((run) => 'field' in run)

function measure(
  paragraph: Paragraph,
  style: TextStyle,
  marker: string | null,
  fonts: Fonts,
  fields: () => FieldValues,
): Measured {
  if (hasField(paragraph)) {
    return measureParagraph({ ...resolveParagraph(paragraph, style, fields()), marker }, fonts)
  }
  const { version } = fonts
  const found = known.get(paragraph)
  if (
    found?.style === style &&
    found.marker === marker &&
    found.fonts === fonts &&
    found.version === version
  ) {
    return found.measured
  }
  const measured = measureParagraph({ ...resolveParagraph(paragraph, style, {}), marker }, fonts)
  known.set(paragraph, { style, marker, fonts, version, measured })
  return measured
}

export function fillBoxes(
  story: Story,
  styles: Record<Id, TextStyle>,
  frames: TextFrame[],
  fonts: Fonts,
  { fields = () => ({}), photo = () => undefined }: FlowOptions,
): Piece[][] {
  const boxes = frames.map((): Piece[] => [])
  const isLinked = frames.length > 1
  const rooms = frames.map((frame) => ({
    width: columnWidth(frame),
    height: Math.max(0, frame.height - 2 * frame.inset),
    columns: frame.columns,
  }))
  let box = 0
  let column = 0
  let bottom = 0
  let gap = 0
  let fits = true
  let number = 0

  const room = () => rooms[box]!
  const nextWidth = () => (column < room().columns - 1 ? room() : rooms[box + 1])?.width
  const advance = (toNextBox = false) => {
    if (!toNextBox && column < room().columns - 1) column++
    else {
      box++
      column = 0
    }
    bottom = 0
  }

  const looksOf = (paragraph: Paragraph) => {
    const style = styles[paragraph.styleId]
    if (!style) throw new Error(`There is no text style ${paragraph.styleId}`)
    return { style, look: { ...style.paragraph, ...paragraph.look } }
  }
  const pictureRow = (paragraph: Paragraph, measured: Measured): Row[] => {
    const size = paragraph.photoId ? photo(paragraph.photoId) : undefined
    if (!paragraph.photoId || !size) return []
    const { width, height } = room()
    const across = Math.min(width, size.width / pictureDensity, (height * size.width) / size.height)
    const tall = (across * size.height) / size.width
    const isLast = !measured.ends.length
    const picture = { width: across, height: tall, photoId: paragraph.photoId }
    return [{ start: 0, end: 0, isHyphenated: false, isLast, ascent: tall, height: tall, picture }]
  }
  const rowsIn = (paragraph: Paragraph, measured: Measured): Row[] => {
    const pictures = pictureRow(paragraph, measured)
    return pictures.length && !measured.ends.length
      ? pictures
      : [...pictures, ...rowsOf(measured, room().width, fonts, 0)]
  }
  const endsBox = (heading: number): boolean => {
    let [end, space] = [bottom, gap]
    for (const next of story.paragraphs.slice(heading)) {
      const { style, look } = looksOf(next)
      const isHeading = headings.has(next.styleId)
      if (look.newPage && end > bottom) return false
      const marker = markerFor(look.list, 1)
      const rows = rowsIn(
        next,
        measure(next, style, marker, fonts, () => fields(box)),
      )
      const first = isHeading || rows.length <= shortest ? rows : rows.slice(0, 2)
      end += space + look.spaceBefore + first.reduce((sum, { height }) => sum + height, 0)
      if (end > room().height + tolerance) return true
      if (!isHeading) return false
      space = look.spaceAfter
    }
    return false
  }

  for (const [index, paragraph] of story.paragraphs.entries()) {
    const { style, look } = looksOf(paragraph)
    number = look.list === 'number' ? number + 1 : 0
    const marker = markerFor(look.list, number)
    if (look.newPage && boxes[box]?.length) {
      if (box < frames.length - 1) advance(true)
      else fits = false
    }
    const measured = measure(paragraph, style, marker, fonts, () => fields(box))
    const textRows = (from: number, width = room().width) => rowsOf(measured, width, fonts, from)
    const place = (rows: Row[], isStart: boolean) => {
      for (const [at, row] of rows.entries()) {
        const top = bottom && bottom + gap + (isStart && at === 0 ? look.spaceBefore : 0)
        fits &&= top + row.height <= room().height + tolerance
        boxes[box]?.push({ measured, index, row, column, top, fits })
        bottom = top + row.height
        gap = row.isLast ? look.spaceAfter : 0
      }
    }
    const fitting = (rows: Row[], isStart: boolean): number => {
      let end = bottom && bottom + gap + (isStart ? look.spaceBefore : 0)
      const over = rows.findIndex((row) => {
        end += row.height
        return end > room().height + tolerance
      })
      return over < 0 ? rows.length : over
    }

    if (isLinked && bottom && headings.has(paragraph.styleId) && nextWidth() && endsBox(index)) {
      advance()
    }
    let rows = rowsIn(paragraph, measured)
    let isStart = true
    while (rows.length) {
      const isEnd = box === frames.length - 1 && column === room().columns - 1
      const count = fitting(rows, isStart)
      if (!fits || isEnd || count === rows.length) {
        place(rows, isStart)
        break
      }
      let kept = count
      if (isLinked) {
        const width = nextWidth()
        const left = (from: number) =>
          width === room().width || rows[from]?.picture
            ? rows.length - from
            : textRows(rows[from]?.start ?? 0, width).length
        const lead = rows[0]?.picture ? 1 : 0
        while (kept > lead + 1 && left(kept) === 1) kept--
        if (kept === lead + 1 && isStart && rows.length > kept) kept = lead
        if (!kept && !bottom) kept = count
      }
      place(rows.slice(0, kept), isStart)
      const next = rows[kept]!
      isStart &&= kept === 0
      const { width } = room()
      advance()
      if (isStart) rows = rowsIn(paragraph, measured)
      else rows = room().width === width ? rows.slice(kept) : textRows(next.start)
    }
  }
  return boxes
}
