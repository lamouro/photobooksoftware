import type { Box, Color, Id, Story, TextBox, TextLook, TextStyle } from '@photobook/core'
import type { TextPosition } from './caret.ts'
import type { EmojiPart } from './emoji.ts'
import type { FontFace } from './faces.ts'
import { fillBoxes, type Piece } from './flow.ts'
import type { Fonts } from './fonts.ts'
import { clustersOf, hangingSpace, hyphenFor, isNewline, widthOf } from './measure.ts'
import type { FieldValues, ResolvedParagraph, SourcedParagraph } from './resolve.ts'
import { type Cluster, type Glyph, type TextProblem, textSize } from './shape.ts'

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
  picture?: Box & { photoId: Id }
}
export type TextOverflow = { lines: number; height: number; paragraph: number; offset: number }
export type TextLayout = {
  paragraphs: ResolvedParagraph[]
  lines: TextLine[]
  overflow: TextOverflow | null
  problems: TextProblem[]
}

const raise = 0.34
const lower = 0.16
const stretchySpace = /^[ \u00a0]$/
export const shifts = { normal: 0, raised: -raise, lowered: lower }

function placeRuns(clusters: Cluster[], start: number, baseline: number, stretch: number) {
  const runs: GlyphRun[] = []
  const edges: number[] = []
  let previous: Cluster | undefined
  let x = start
  for (const cluster of clusters) {
    const { look, face, size, text } = cluster
    edges.push(x)
    let run = runs.at(-1)
    if (!run || previous?.look !== look || previous.face !== face) {
      const y = baseline + look.size * shifts[look.baseline]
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

function underlinesFor(
  clusters: Cluster[],
  edges: number[],
  baseline: number,
  fonts: Fonts,
): Underline[] {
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
          y: baseline + look.size * shifts[look.baseline] - underlinePosition * scale,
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

const emojiIn = (
  clusters: Cluster[],
  edges: number[],
  baseline: number,
  fonts: Fonts,
): EmojiPicture[] =>
  clusters.flatMap(({ isEmoji, look, size, text }, index) => {
    const parts = isEmoji && fonts.emoji(text)
    const y = baseline + look.size * shifts[look.baseline] - size * (1 - descent)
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

const nothingHere = { marker: null, spans: [] }

function resolvedPart(pieces: Piece[]): ResolvedParagraph {
  const { source, ends } = pieces[0]!.measured
  const [first, last] = [pieces[0]!.row, pieces.at(-1)!.row]
  if (first.start === 0 && last.isLast) {
    return { look: source.look, marker: source.marker, spans: source.spans }
  }
  const from = first.start ? (ends[first.start - 1] ?? 0) : 0
  const to = ends[last.end - 1] ?? 0
  let at = 0
  const spans = source.spans.flatMap(({ text, look }) => {
    const part = text.slice(Math.max(0, from - at), Math.max(0, to - at))
    at += text.length
    return part ? [{ text: part, look }] : []
  })
  return first.start === 0
    ? { look: source.look, marker: source.marker, spans }
    : { look: { ...source.look, firstLineIndent: 0, spaceBefore: 0 }, marker: null, spans }
}

function drawPiece(
  { measured, row, index, column, top, fits }: Piece,
  frame: TextFrame,
  drop: number,
  fonts: Fonts,
): TextLine {
  const { source, markers, indent } = measured
  const { look, text } = source
  const width = columnWidth(frame)
  const left = frame.inset + column * (width + frame.columnGap)
  const placed = { paragraph: index, column, top: top + drop, height: row.height, fits }
  if (row.picture) {
    const { width: across, height } = row.picture
    const x = left + (width - across) / 2
    return {
      ...placed,
      text: '',
      x,
      baseline: top + drop + height,
      width: across,
      runs: [],
      underlines: [],
      emoji: [],
      stops: row.isLast ? [{ offset: 0, x: left }] : [],
      picture: { x, y: top + drop, width: across, height, photoId: row.picture.photoId },
    }
  }
  const line = clustersOf(measured, fonts).slice(row.start, row.end)
  const start = row.start ? (measured.ends[row.start - 1] ?? 0) : 0
  const own = line.slice(
    0,
    line.findLastIndex((part) => !hangingSpace.test(part.text) && !isNewline(part)) + 1,
  )
  const ending = own.at(-1)
  const inked = row.isHyphenated && ending ? [...own, ...hyphenFor(ending.look, fonts)] : own
  const isOpening = row.start === 0
  const room = width - indent - (isOpening ? look.firstLineIndent : 0)
  const inkWidth = widthOf(inked)
  const spaces = inked.filter((part) => stretchySpace.test(part.text)).length
  const justified = look.align === 'justify' && !row.isLast && !isNewline(line.at(-1)) && spaces > 0
  const slack = Math.max(0, room - inkWidth)
  const stretch = justified ? slack / spaces : 0
  const shift = { left: 0, justify: 0, center: slack / 2, right: slack }[look.align]
  const x = left + width - room + shift
  const baseline = top + drop + row.ascent
  const { edges } = placeRuns(line, x, baseline, stretch)
  const { runs, edges: inkEdges } = placeRuns(inked, x, baseline, stretch)
  const bullet = isOpening ? placeRuns(markers, x - indent, baseline, 0).runs : []
  return {
    ...placed,
    text: text.slice(start, line.at(-1)?.end ?? start),
    x,
    baseline,
    width: inkWidth + stretch * spaces,
    runs: [...bullet, ...runs],
    underlines: underlinesFor(inked, inkEdges, baseline, fonts),
    emoji: emojiIn(inked, inkEdges, baseline, fonts),
    stops: stopsFor(source, line, edges, start, left + width, row.isLast),
  }
}

export const columnWidth = ({ width, inset, columns, columnGap }: TextFrame): number =>
  Math.max(0, (width - 2 * inset - columnGap * (columns - 1)) / columns)

export type FlowOptions = {
  fields?: (box: number) => FieldValues
  photo?: (id: Id) => { width: number; height: number } | undefined
}
export type TextFlow = {
  isOver: boolean
  used: number
  layout: (box: number) => TextLayout
  boxAt: (position: TextPosition) => number
  startOf: (box: number) => TextPosition | null
}

function drawBox(
  pieces: Piece[],
  frame: TextFrame,
  paragraphs: ResolvedParagraph[],
  fonts: Fonts,
): TextLayout {
  const room = Math.max(0, frame.height - 2 * frame.inset)
  const hidden = pieces.filter(({ fits }) => !fits)
  const used = Math.max(0, ...pieces.map(({ row, top }) => top + row.height))
  const share = { top: 0, middle: 0.5, bottom: 1 }[frame.verticalAlign]
  const drop = frame.inset + (hidden.length ? 0 : (room - used) * share)
  const lines = pieces.map((piece) => drawPiece(piece, frame, drop, fonts))
  const cut = lines.find(({ fits }) => !fits)
  const problems = [...new Set(pieces.map(({ measured }) => measured))].flatMap(
    (each) => each.problems,
  )
  return {
    paragraphs,
    lines,
    overflow: cut
      ? {
          lines: hidden.length,
          height: used - room,
          paragraph: cut.paragraph,
          offset: cut.stops[0]?.offset ?? 0,
        }
      : null,
    problems: [...new Map(problems.map((each) => [JSON.stringify(each), each])).values()],
  }
}

export function flowText(
  story: Story,
  styles: Record<Id, TextStyle>,
  frames: TextFrame[],
  fonts: Fonts,
  options: FlowOptions = {},
): TextFlow {
  const boxes = fillBoxes(story, styles, frames, fonts, options)
  const drawn = new Map<number, TextLayout>()
  let starts: (TextPosition | null)[] | null = null
  const startOf = (box: number): TextPosition | null => {
    const piece = boxes[box]?.[0]
    if (!piece) return null
    const { source, ends } = piece.measured
    const start = piece.row.start ? (ends[piece.row.start - 1] ?? 0) : 0
    return { paragraph: piece.index, offset: source.offsets.findIndex((at) => at >= start) }
  }
  const layout = (box: number): TextLayout => {
    const known = drawn.get(box)
    if (known) return known
    const pieces = boxes[box] ?? []
    const byParagraph = Map.groupBy(pieces, ({ index }) => index)
    const paragraphs = story.paragraphs.map(({ styleId }, index): ResolvedParagraph => {
      const own = byParagraph.get(index)
      return own ? resolvedPart(own) : { look: styles[styleId]!.paragraph, ...nothingHere }
    })
    const made = drawBox(pieces, frames[box]!, paragraphs, fonts)
    drawn.set(box, made)
    return made
  }
  return {
    isOver: boxes.at(-1)?.some(({ fits }) => !fits) ?? false,
    used: boxes.findLastIndex((pieces) => pieces.length > 0) + 1,
    layout,
    startOf,
    boxAt: ({ paragraph, offset }) => {
      starts ??= boxes.map((_, box) => startOf(box))
      const isReached = (start: TextPosition | null) =>
        start !== null &&
        (start.paragraph < paragraph || (start.paragraph === paragraph && start.offset <= offset))
      return Math.max(0, starts.findLastIndex(isReached))
    },
  }
}

export const layoutText = (
  story: Story,
  styles: Record<Id, TextStyle>,
  frame: TextFrame,
  fonts: Fonts,
  fields: FieldValues = {},
): TextLayout => flowText(story, styles, [frame], fonts, { fields: () => fields }).layout(0)
