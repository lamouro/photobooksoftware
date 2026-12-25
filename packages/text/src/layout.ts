import type { Color, Id, Story, TextBox, TextLook, TextStyle } from '@photobook/core'
import { LineBreaker } from 'linebreak'
import type { EmojiPart } from './emoji.ts'
import type { FontFace } from './faces.ts'
import type { Fonts } from './fonts.ts'
import { type FieldValues, type ResolvedParagraph, resolveStory } from './resolve.ts'
import type { SourcedParagraph } from './resolve.ts'
import { type Cluster, type Glyph, shapeSpans, type TextProblem, textSize } from './shape.ts'

export type TextFrame = Pick<
  TextBox,
  'width' | 'height' | 'verticalAlign' | 'inset' | 'columns' | 'columnGap'
>
export type GlyphRun = {
  face: FontFace
  size: number
  color: Color
  x: number
  y: number
  width: number
  text: string
  glyphs: Glyph[]
}
export type Underline = { x: number; y: number; width: number; thickness: number; color: Color }
type CaretStop = { offset: number; x: number }
export type EmojiPicture = { x: number; y: number; size: number; parts: EmojiPart[] }
export type TextLine = {
  paragraph: number
  column: number
  text: string
  x: number
  baseline: number
  width: number
  top: number
  height: number
  fits: boolean
  runs: GlyphRun[]
  underlines: Underline[]
  emoji: EmojiPicture[]
  stops: CaretStop[]
}
export type TextOverflow = { lines: number; height: number; paragraph: number; offset: number }
export type TextLayout = {
  paragraphs: ResolvedParagraph[]
  lines: TextLine[]
  overflow: TextOverflow | null
  problems: TextProblem[]
}

type Metrics = { ascent: number; descent: number }
type Measured = Omit<TextLine, 'column' | 'fits' | 'top'> & {
  ascent: number
  spaceBefore: number
  spaceAfter: number
}

const tolerance = 0.001
const raise = 0.34
const lower = 0.16
const hangingSpace = /^[ \t\u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]$/
const stretchySpace = /^[ \u00a0]$/
const newline = /^(\r\n|[\n\v\f\r\u0085\u2028\u2029])$/
const bulletIndent = 1.5
const numberIndent = 2
const markerGap = 0.35
export const shifts = { normal: 0, raised: -raise, lowered: lower }

const trailingSpacing = ({ look, size }: Cluster) => (look.letterSpacing / 1000) * size
const isNewline = (cluster: Cluster | undefined) => !!cluster && newline.test(cluster.text)

function widthOf(clusters: Cluster[]): number {
  const last = clusters.at(-1)
  const sum = clusters.reduce((total, { width }) => total + width, 0)
  return last ? sum - trailingSpacing(last) : 0
}

function breaksIn(text: string): Set<number> {
  const breaks = new Set<number>()
  for (const { position } of new LineBreaker(text)) {
    if (text[position - 1] !== '\u00ad') breaks.add(position)
  }
  return breaks
}

function breakLines(
  clusters: Cluster[],
  text: string,
  room: (first: boolean) => number,
): Cluster[][] {
  const breaks = breaksIn(text)
  const lines: Cluster[][] = []
  let line: Cluster[] = []
  let width = 0
  let lastBreak = 0
  const finish = (count: number) => {
    lines.push(line.slice(0, count))
    line = line.slice(count)
    width = line.reduce((sum, cluster) => sum + cluster.width, 0)
    lastBreak = line.findLastIndex(({ end }) => breaks.has(end)) + 1
  }
  for (const cluster of clusters) {
    if (isNewline(cluster)) {
      line.push(cluster)
      finish(line.length)
      continue
    }
    const full = () =>
      width + cluster.width - trailingSpacing(cluster) > room(!lines.length) + tolerance
    if (!hangingSpace.test(cluster.text)) {
      while (line.length && full()) finish(lastBreak || line.length)
    }
    line.push(cluster)
    width += cluster.width
    if (breaks.has(cluster.end)) lastBreak = line.length
  }
  return line.length || !lines.length || isNewline(clusters.at(-1)) ? [...lines, line] : lines
}

function metricsOf(look: TextLook, lineSpacing: number, fonts: Fonts): Metrics {
  const [face] = fonts.choices(look)
  if (!face) throw new Error('There are no fonts to draw text with')
  const { ascent, descent, unitsPerEm } = fonts.font(face)
  const scale = look.size / unitsPerEm
  const lead = (look.size * lineSpacing - (ascent - descent) * scale) / 2
  return { ascent: ascent * scale + lead, descent: -descent * scale + lead }
}

function placeRuns(clusters: Cluster[], start: number, stretch: number) {
  const runs: GlyphRun[] = []
  const edges: number[] = []
  let previous: Cluster | undefined
  let x = start
  for (const cluster of clusters) {
    const { look, face, size, text } = cluster
    edges.push(x)
    let run = runs.at(-1)
    if (!run || previous?.look !== look || previous.face !== face) {
      const y = look.size * shifts[look.baseline]
      run = { face, size, color: look.color, x, y, width: 0, text: '', glyphs: [] }
      runs.push(run)
    }
    for (const glyph of cluster.glyphs) {
      run.glyphs.push({ ...glyph, x: x + glyph.x, y: run.y + glyph.y })
    }
    run.text += text
    x += cluster.width + (stretchySpace.test(text) ? stretch : 0)
    run.width = x - run.x
    previous = cluster
  }
  edges.push(x)
  return { runs: runs.filter(({ glyphs }) => glyphs.length), edges }
}

function underlinesFor(clusters: Cluster[], edges: number[], fonts: Fonts): Underline[] {
  const underlines: Underline[] = []
  let previous: TextLook | undefined
  for (const [index, { look }] of clusters.entries()) {
    const x = edges[index] ?? 0
    const width = (edges[index + 1] ?? x) - x
    const face = look.underline && fonts.choices(look)[0]
    if (face) {
      const last = underlines.at(-1)
      if (last && previous === look) last.width += width
      else {
        const { underlinePosition, underlineThickness, unitsPerEm } = fonts.font(face)
        const scale = textSize(look) / unitsPerEm
        underlines.push({
          x,
          y: look.size * shifts[look.baseline] - underlinePosition * scale,
          width,
          thickness: underlineThickness * scale,
          color: look.color,
        })
      }
    }
    previous = look
  }
  return underlines
}

const descent = 0.14

const emojiIn = (clusters: Cluster[], edges: number[], fonts: Fonts): EmojiPicture[] =>
  clusters.flatMap(({ isEmoji, look, size, text }, index) => {
    const parts = isEmoji && fonts.emoji(text)
    const y = look.size * shifts[look.baseline] - size * (1 - descent)
    return parts ? [{ x: edges[index] ?? 0, y, size, parts }] : []
  })

function stopsFor(
  { offsets }: SourcedParagraph,
  line: Cluster[],
  edges: number[],
  start: number,
  right: number,
  last: boolean,
): CaretStop[] {
  const positions = new Map<number, number>([[start, edges[0] ?? 0]])
  for (const [index, cluster] of line.entries()) {
    const from = edges[index] ?? 0
    const to = edges[index + 1] ?? from
    const units = cluster.steps
    for (let step = 1; step <= units; step++) {
      const offset = cluster.start + Math.round(((cluster.end - cluster.start) * step) / units)
      positions.set(offset, Math.min(from + ((to - from) * step) / units, right))
    }
  }
  const ending = line.at(-1)
  if (ending && (isNewline(ending) || (!last && hangingSpace.test(ending.text)))) {
    positions.delete(ending.end)
  }
  return offsets.flatMap((position, offset) => {
    const x = positions.get(position)
    return x === undefined ? [] : [{ offset, x }]
  })
}

function measureParagraph(
  paragraph: SourcedParagraph,
  index: number,
  width: number,
  fonts: Fonts,
  report: (problem: TextProblem) => void,
): Measured[] {
  const { look, marker, spans, text } = paragraph
  const clusters = shapeSpans(spans, fonts, report)
  const opening = clusters[0]?.look ?? spans[0]?.look
  if (!opening) return []
  const markers = marker
    ? shapeSpans(
        [{ text: marker, look: { ...opening, underline: false, baseline: 'normal' } }],
        fonts,
        report,
      )
    : []
  const indent = marker
    ? Math.max(
        opening.size * (look.list === 'number' ? numberIndent : bulletIndent),
        widthOf(markers) + opening.size * markerGap,
      )
    : 0
  const indentOf = (first: boolean) => indent + (first ? look.firstLineIndent : 0)
  const lines = breakLines(clusters, text, (first) => width - indentOf(first))
  let start = 0
  return lines.map((line, number) => {
    const first = number === 0
    const last = number === lines.length - 1
    const room = width - indentOf(first)
    const inked = line.slice(
      0,
      line.findLastIndex((part) => !hangingSpace.test(part.text) && !isNewline(part)) + 1,
    )
    const inkWidth = widthOf(inked)
    const spaces = inked.filter((part) => stretchySpace.test(part.text)).length
    const justified = look.align === 'justify' && !last && !isNewline(line.at(-1)) && spaces > 0
    const slack = Math.max(0, room - inkWidth)
    const stretch = justified ? slack / spaces : 0
    const shift = { left: 0, justify: 0, center: slack / 2, right: slack }[look.align]
    const x = indentOf(first) + shift
    const { edges } = placeRuns(line, x, stretch)
    const { runs } = placeRuns(inked, x, stretch)
    const bullet = first ? placeRuns(markers, x - indent, 0).runs : []
    const before = clusters.findLast(({ end }) => end <= start)?.look ?? opening
    const metrics = (line.length ? line.map((part) => part.look) : [before])
      .filter((part, position, all) => all.indexOf(part) === position)
      .map((part) => metricsOf(part, look.lineSpacing, fonts))
    const ascent = Math.max(...metrics.map((part) => part.ascent))
    const height = ascent + Math.max(...metrics.map((part) => part.descent))
    const end = line.at(-1)?.end ?? start
    const measured: Measured = {
      paragraph: index,
      text: text.slice(start, end),
      x,
      baseline: 0,
      width: inkWidth + stretch * spaces,
      ascent,
      height,
      runs: [...bullet, ...runs],
      underlines: underlinesFor(inked, edges, fonts),
      emoji: emojiIn(inked, edges, fonts),
      stops: stopsFor(paragraph, line, edges, start, width, last),
      spaceBefore: first ? look.spaceBefore : 0,
      spaceAfter: last ? look.spaceAfter : 0,
    }
    start = end
    return measured
  })
}

function moved(line: Measured, column: number, left: number, top: number, fits: boolean): TextLine {
  const { ascent, spaceBefore: _before, spaceAfter: _after, ...rest } = line
  const baseline = top + ascent
  return {
    ...rest,
    column,
    fits,
    top,
    x: line.x + left,
    baseline,
    runs: line.runs.map((run) => ({
      ...run,
      x: run.x + left,
      y: run.y + baseline,
      glyphs: run.glyphs.map((glyph) => ({
        ...glyph,
        x: glyph.x + left,
        y: glyph.y + baseline,
      })),
    })),
    underlines: line.underlines.map((rule) => ({
      ...rule,
      x: rule.x + left,
      y: rule.y + baseline,
    })),
    emoji: line.emoji.map((picture) => ({
      ...picture,
      x: picture.x + left,
      y: picture.y + baseline,
    })),
    stops: line.stops.map(({ offset, x }) => ({ offset, x: x + left })),
  }
}

export const columnWidth = ({ width, inset, columns, columnGap }: TextFrame): number =>
  Math.max(0, (width - 2 * inset - columnGap * (columns - 1)) / columns)

export function layoutText(
  story: Story,
  styles: Record<Id, TextStyle>,
  frame: TextFrame,
  fonts: Fonts,
  fields: FieldValues = {},
): TextLayout {
  const problems = new Map<string, TextProblem>()
  const report = (problem: TextProblem) => problems.set(JSON.stringify(problem), problem)
  const paragraphs = resolveStory(story, styles, fields)
  const { columns } = frame
  const width = columnWidth(frame)
  const room = Math.max(0, frame.height - 2 * frame.inset)
  const measured = paragraphs.flatMap((paragraph, index) =>
    measureParagraph(paragraph, index, width, fonts, report),
  )

  const placed: { line: Measured; column: number; top: number; fits: boolean }[] = []
  let column = 0
  let bottom = 0
  let gap = 0
  let fits = true
  for (const line of measured) {
    let top = bottom && bottom + gap + line.spaceBefore
    while (top + line.height > room + tolerance && column < columns - 1) {
      column++
      top = 0
    }
    fits &&= top + line.height <= room + tolerance
    placed.push({ line, column, top, fits })
    bottom = top + line.height
    gap = line.spaceAfter
  }

  const hidden = placed.filter((entry) => !entry.fits)
  const [cut] = hidden
  const used = Math.max(0, ...placed.map(({ line, top }) => top + line.height))
  const share = { top: 0, middle: 0.5, bottom: 1 }[frame.verticalAlign]
  const drop = frame.inset + (cut ? 0 : (room - used) * share)
  const lines = placed.map((entry) =>
    moved(
      entry.line,
      entry.column,
      frame.inset + entry.column * (width + frame.columnGap),
      drop + entry.top,
      entry.fits,
    ),
  )
  return {
    paragraphs: paragraphs.map(({ look, marker, spans }) => ({ look, marker, spans })),
    lines,
    overflow: cut
      ? {
          lines: hidden.length,
          height: used - room,
          paragraph: cut.line.paragraph,
          offset: cut.line.stops[0]?.offset ?? 0,
        }
      : null,
    problems: [...problems.values()],
  }
}
