import type { TextLook } from '@photobook/core'
import type { Font } from 'fontkit'
import { wantsPicture } from './emoji.ts'
import type { FontFace } from './faces.ts'
import type { Fonts } from './fonts.ts'
import type { ResolvedSpan } from './resolve.ts'

export type TextProblem =
  | { kind: 'family'; family: string }
  | { kind: 'substituted' | 'missing' | 'unsupported' | 'emoji'; character: string }

export type Glyph = { id: number; x: number; y: number; text: string }
export type Cluster = {
  start: number
  end: number
  text: string
  look: TextLook
  face: FontFace
  size: number
  glyphs: Glyph[]
  width: number
  steps: number
  isEmoji: boolean
}

const smallScale = 0.62
const invisible = /^[\p{Cc}\p{Cf}\u2028\u2029]+$/u
const unsupported =
  /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}]/u
const joiner = '\u200d'
const aroundJoiner = /(?=\u200d)|(?<=\u200d)/
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })

const split = (text: string) => Array.from(graphemes.segment(text), ({ segment }) => segment)
const drawable = (font: Font, unit: string) =>
  [unit.normalize('NFC'), unit, unit.normalize('NFD')].find((form) =>
    Array.from(form).every(
      (part) => invisible.test(part) || font.hasGlyphForCodePoint(part.codePointAt(0) ?? 0),
    ),
  )
const parts = (text: string) => Array.from(text.normalize('NFD')).length

export const textSize = ({ baseline, size }: TextLook): number =>
  baseline === 'normal' ? size : size * smallScale

function shapeSegment(
  segment: Omit<Cluster, 'glyphs' | 'width' | 'steps' | 'isEmoji'> & { isEmoji?: boolean },
  fonts: Fonts,
): Cluster[] {
  const { text, look, face, size, start } = segment
  const units = split(text)
  if (segment.isEmoji || invisible.test(text)) {
    const width = segment.isEmoji ? size * (1 + look.letterSpacing / 1000) : 0
    return [{ isEmoji: false, ...segment, glyphs: [], width, steps: 1 }]
  }
  const font = fonts.font(face)
  const scale = size / font.unitsPerEm
  const apart = () => {
    let from = start
    return units.flatMap((unit) => {
      const end = from + unit.length
      const shaped = shapeSegment({ ...segment, start: from, end, text: unit }, fonts)
      from = end
      return shaped
    })
  }
  if (unsupported.test(text)) {
    if (units.length > 1) return apart()
    const width = font.getGlyph(0).advanceWidth * scale + (look.letterSpacing / 1000) * size
    const glyphs = [{ id: 0, x: 0, y: 0, text }]
    return [{ ...segment, isEmoji: false, glyphs, width, steps: 1 }]
  }
  const drawn = units.map((unit) => drawable(font, unit) ?? unit).join('')
  const features = look.letterSpacing ? { liga: false, clig: false } : {}
  const { glyphs, positions } = font.layout(drawn, features, null, null, 'ltr')
  const sizes = glyphs.map(({ codePoints }) => parts(String.fromCodePoint(...codePoints)))
  const whole = sizes.reduce((sum, count) => sum + count, 0) === parts(text)
  if (!whole && units.length > 1) return apart()

  const clusters: Cluster[] = []
  let index = 0
  let from = start
  while (from < segment.end) {
    const cluster: Cluster = {
      ...segment,
      start: from,
      end: from,
      text: '',
      glyphs: [],
      width: 0,
      steps: 0,
      isEmoji: false,
    }
    let expected = 0
    let found = 0
    do {
      const unit = units.shift() ?? ''
      cluster.text += unit
      cluster.steps++
      expected += parts(unit)
      while (index < glyphs.length && (found < expected || !units.length)) {
        const position = positions[index]
        found += sizes[index] ?? 0
        cluster.glyphs.push({
          id: glyphs[index]?.id ?? 0,
          x: cluster.width + (position?.xOffset ?? 0) * scale,
          y: -(position?.yOffset ?? 0) * scale,
          text: String.fromCodePoint(...(glyphs[index]?.codePoints ?? [])),
        })
        cluster.width += (position?.xAdvance ?? 0) * scale
        index++
      }
    } while (found > expected && units.length)
    cluster.width += (look.letterSpacing / 1000) * size
    cluster.end = from + cluster.text.length
    from = cluster.end
    clusters.push(cluster)
  }
  return clusters
}

export function shapeSpans(
  spans: ResolvedSpan[],
  fonts: Fonts,
  report: (problem: TextProblem) => void,
): Cluster[] {
  let start = 0
  return spans.flatMap(({ text, look }) => {
    if (!fonts.has(look.family)) report({ kind: 'family', family: look.family })
    const choices = fonts.choices(look)
    const [first] = choices
    if (!first) throw new Error('There are no fonts to draw text with')
    const boxed =
      choices.find((choice) => fonts.font(choice).getGlyph(0).path.commands.length) ?? first
    const segments: { text: string; face: FontFace | null; blank: boolean; isEmoji: boolean }[] = []
    const units = split(text.replaceAll('\t', ' ')).flatMap((unit) =>
      unit.includes(joiner) && wantsPicture(unit) && !fonts.emoji(unit)
        ? unit.split(aroundJoiner)
        : [unit],
    )
    for (const unit of units) {
      const hidden = invisible.test(unit)
      const blank = unsupported.test(unit)
      const found: FontFace | undefined = hidden
        ? first
        : choices.find((choice) => drawable(fonts.font(choice), unit) !== undefined)
      const isEmoji: boolean =
        !hidden && !blank && (wantsPicture(unit) || !found) && fonts.emoji(unit) !== null
      const face: FontFace = blank ? boxed : (found ?? boxed)
      if (isEmoji) report({ kind: 'emoji', character: unit })
      else if (blank) report({ kind: 'unsupported', character: unit })
      else if (!found) report({ kind: 'missing', character: unit })
      else if (face !== first) report({ kind: 'substituted', character: unit })
      const last = segments.at(-1)
      if (last && !hidden && !isEmoji && last.blank === blank && last.face === face) {
        last.text += unit
      } else segments.push({ text: unit, face: hidden || isEmoji ? null : face, blank, isEmoji })
    }
    return segments.flatMap(({ text: part, face: chosen, isEmoji }) => {
      const end = start + part.length
      const shaped = shapeSegment(
        { start, end, text: part, look, face: chosen ?? first, size: textSize(look), isEmoji },
        fonts,
      )
      start = end
      return shaped
    })
  })
}
