import type { Id, TextLook } from '@photobook/core'
import { LineBreaker } from 'linebreak'
import type { Fonts } from './fonts.ts'
import { hyphenPlaces } from './hyphenate.ts'
import type { SourcedParagraph } from './resolve.ts'
import { type Cluster, shapeSpans, type TextProblem } from './shape.ts'

export type Row = {
  start: number
  end: number
  isHyphenated: boolean
  isLast: boolean
  ascent: number
  height: number
  picture: { width: number; height: number; photoId: Id } | null
}
type LineMetrics = { ascent: number; descent: number }
export type Measured = {
  source: SourcedParagraph
  problems: TextProblem[]
  markers: Cluster[]
  indent: number
  ends: Int32Array
  widths: Float64Array
  spacing: Float64Array
  kinds: Uint8Array
  lookOf: Uint16Array
  looks: { look: TextLook; metrics: LineMetrics; hyphen: number | null }[]
}

const tolerance = 0.001
export const hangingSpace = /^[ \t\u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]$/
const newline = /^(\r\n|[\n\v\f\r\u0085\u2028\u2029])$/
const bulletIndent = 1.5
const numberIndent = 2
const markerGap = 0.35
const [hangs, breaksLine, mayBreak] = [1, 2, 4]
const mostKept = 200
const longestWord = 200
const kept = new Map<Measured, Cluster[]>()

const trailingSpacing = ({ look, size }: Cluster) => (look.letterSpacing / 1000) * size
export const isNewline = (cluster: Cluster | undefined) => !!cluster && newline.test(cluster.text)

export function widthOf(clusters: Cluster[]): number {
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

function metricsOf(look: TextLook, lineSpacing: number, fonts: Fonts): LineMetrics {
  const [face] = fonts.choices(look)
  if (!face) throw new Error('There are no fonts to draw text with')
  const { ascent, descent, unitsPerEm } = fonts.font(face)
  const scale = look.size / unitsPerEm
  const lead = (look.size * lineSpacing - (ascent - descent) * scale) / 2
  return { ascent: ascent * scale + lead, descent: -descent * scale + lead }
}

function keep(measured: Measured, clusters: Cluster[]): Cluster[] {
  kept.delete(measured)
  kept.set(measured, clusters)
  const [oldest] = kept.keys()
  if (kept.size > mostKept && oldest) kept.delete(oldest)
  return clusters
}

export const clustersOf = (measured: Measured, fonts: Fonts): Cluster[] =>
  keep(measured, kept.get(measured) ?? shapeSpans(measured.source.spans, fonts, () => {}))

export const hyphenFor = (look: TextLook, fonts: Fonts): Cluster[] =>
  shapeSpans([{ text: '-', look: { ...look, capitals: false } }], fonts, () => {})

export function measureParagraph(source: SourcedParagraph, fonts: Fonts): Measured {
  const { look, marker, spans, text } = source
  const problems = new Map<string, TextProblem>()
  const report = (problem: TextProblem) => problems.set(JSON.stringify(problem), problem)
  const clusters = shapeSpans(spans, fonts, report)
  const opening = clusters[0]?.look ?? spans[0]?.look
  if (!opening) throw new Error('This paragraph has no look')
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
  const breaks = breaksIn(text)
  const looks = [...new Set([opening, ...clusters.map((cluster) => cluster.look)])]
  const places = new Map(looks.map((each, index) => [each, index]))
  const kindOf = (cluster: Cluster) =>
    (hangingSpace.test(cluster.text) ? hangs : 0) |
    (isNewline(cluster) ? breaksLine : 0) |
    (breaks.has(cluster.end) ? mayBreak : 0)
  const measured: Measured = {
    source,
    problems: [...problems.values()],
    markers,
    indent,
    ends: Int32Array.from(clusters, ({ end }) => end),
    widths: Float64Array.from(clusters, ({ width }) => width),
    spacing: Float64Array.from(clusters, trailingSpacing),
    kinds: Uint8Array.from(clusters, kindOf),
    lookOf: Uint16Array.from(clusters, (cluster) => places.get(cluster.look) ?? 0),
    looks: looks.map((each) => ({
      look: each,
      metrics: metricsOf(each, look.lineSpacing, fonts),
      hyphen: null,
    })),
  }
  keep(measured, clusters)
  return measured
}

type Broken = Pick<Row, 'start' | 'end' | 'isHyphenated'>

export function rowsOf(measured: Measured, width: number, fonts: Fonts, from = 0): Row[] {
  const { source, indent, ends, widths, spacing, kinds, lookOf, looks } = measured
  const { look, text } = source
  const count = ends.length
  const endOf = (index: number) => (index > 0 ? (ends[index - 1] ?? 0) : 0)
  const is = (index: number, kind: number) => ((kinds[index] ?? 0) & kind) !== 0
  const broken: Broken[] = []
  let start = from
  let filled = 0
  let lastBreak = from
  const room = () => width - indent - (start === 0 ? look.firstLineIndent : 0)
  const finish = (end: number, before: number, isHyphenated = false) => {
    broken.push({ start, end, isHyphenated })
    start = end
    filled = 0
    lastBreak = end
    for (let index = end; index < before; index++) {
      filled += widths[index] ?? 0
      if (is(index, mayBreak)) lastBreak = index + 1
    }
  }
  const hyphenWidth = (index: number) => {
    const own = looks[lookOf[index] ?? 0]
    if (!own) return 0
    own.hyphen ??= widthOf(hyphenFor(own.look, fonts))
    return own.hyphen
  }
  const hyphenBefore = (index: number): number | null => {
    let end = index
    while (end < count && !is(end, mayBreak)) {
      if (end - lastBreak > longestWord) return null
      end++
    }
    const places = hyphenPlaces(text.slice(endOf(lastBreak), ends[Math.min(end, count - 1)]))
    let reach = 0
    for (let at = start; at < lastBreak; at++) reach += widths[at] ?? 0
    let found: number | null = null
    for (let at = lastBreak; at < index; at++) {
      reach += widths[at] ?? 0
      const isPlace = places.includes((ends[at] ?? 0) - endOf(lastBreak))
      if (isPlace && reach + hyphenWidth(at) <= room() + tolerance) found = at + 1
    }
    return found
  }
  for (let index = from; index < count; index++) {
    if (is(index, breaksLine)) {
      finish(index + 1, index + 1)
      continue
    }
    const added = widths[index] ?? 0
    const isFull = () => filled + added - (spacing[index] ?? 0) > room() + tolerance
    if (!is(index, hangs)) {
      for (let left = index - start; left > 0 && isFull(); left = index - start) {
        const hyphen = look.align === 'justify' ? hyphenBefore(index) : null
        if (hyphen === null) finish(lastBreak > start ? lastBreak : index, index)
        else finish(hyphen, index, true)
      }
    }
    filled += added
    if (is(index, mayBreak)) lastBreak = index + 1
  }
  if (start < count || !broken.length || is(count - 1, breaksLine)) {
    broken.push({ start, end: count, isHyphenated: false })
  }
  return broken.map((row, index) => {
    const used = new Set(lookOf.subarray(row.start, row.end))
    if (!used.size) used.add(lookOf[row.start - 1] ?? 0)
    const metrics = [...used].flatMap((place) => looks[place]?.metrics ?? [])
    const ascent = Math.max(...metrics.map((each) => each.ascent))
    return {
      ...row,
      isLast: index === broken.length - 1,
      ascent,
      height: ascent + Math.max(...metrics.map((each) => each.descent)),
      picture: null,
    }
  })
}
