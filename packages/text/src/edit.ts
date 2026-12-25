import type { Id, Paragraph, ParagraphLook, Run, Story, TextLook, TextStyle } from '@photobook/core'
import type { TextPosition } from './caret.ts'
import type { FieldValues } from './resolve.ts'

export type TextRange = { from: TextPosition; to: TextPosition }
type Styles = Record<Id, TextStyle>

const placeholder = '\ufffc'
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })
const words = new Intl.Segmenter('en', { granularity: 'word' })

const wordsOf = (runs: Run[], fields?: FieldValues): string =>
  runs
    .map((run) => ('text' in run ? run.text : fields ? (fields[run.field] ?? '') : placeholder))
    .join('')
export const paragraphText = ({ runs }: Paragraph): string => wordsOf(runs)
export const plainText = (paragraphs: Paragraph[], fields: FieldValues = {}): string =>
  paragraphs.map(({ runs }) => wordsOf(runs, fields)).join('\n')
const lengthOf = (paragraph: Paragraph | undefined) =>
  paragraph ? paragraphText(paragraph).length : 0

const isBefore = (a: TextPosition, b: TextPosition): boolean =>
  a.paragraph < b.paragraph || (a.paragraph === b.paragraph && a.offset < b.offset)
export const rangeOf = (a: TextPosition, b: TextPosition): TextRange =>
  isBefore(b, a) ? { from: b, to: a } : { from: a, to: b }
export const isEmptyRange = ({ from, to }: TextRange): boolean => !isBefore(from, to)

export function wholeRange({ paragraphs }: Story): TextRange {
  const paragraph = Math.max(0, paragraphs.length - 1)
  return {
    from: { paragraph: 0, offset: 0 },
    to: { paragraph, offset: lengthOf(paragraphs[paragraph]) },
  }
}

export function placeIn(story: Story, position: TextPosition): TextPosition {
  const { to } = wholeRange(story)
  if (isBefore(to, position)) return to
  const { paragraph, offset } = position
  return { paragraph, offset: Math.min(offset, lengthOf(story.paragraphs[paragraph])) }
}

const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

function sorted<T extends object>(look: T): T {
  return Object.fromEntries(Object.entries(look).toSorted(([a], [b]) => a.localeCompare(b))) as T
}

const lookless = ({ look: _look, ...run }: Run): Run => run
const withLook = (run: Run, look: Partial<TextLook> | undefined): Run =>
  look && Object.keys(look).length ? { ...lookless(run), look: sorted(look) } : lookless(run)

function tidyRuns(added: Run[]): Run[] {
  const runs = added.map((run) => withLook(run, run.look))
  const tidy: Run[] = []
  for (const run of runs) {
    const last = tidy.at(-1)
    if (last && 'text' in last && 'text' in run && isSame(last.look, run.look)) {
      tidy[tidy.length - 1] = { ...last, text: last.text + run.text }
    } else if (!('text' in run) || run.text) tidy.push(run)
  }
  const [first] = runs
  return !tidy.length && first?.look ? [first] : tidy
}

function cut(runs: Run[], from: number, to: number): Run[] {
  let start = 0
  return runs.flatMap((run) => {
    const length = 'text' in run ? run.text.length : 1
    const [a, b] = [Math.max(from - start, 0), Math.min(to - start, length)]
    start += length
    if (a >= b) return []
    return ['text' in run ? { ...run, text: run.text.slice(a, b) } : run]
  })
}

export function textIn({ paragraphs }: Story, { from, to }: TextRange): Paragraph[] {
  return paragraphs.slice(from.paragraph, to.paragraph + 1).map((paragraph, index) => {
    const isLast = from.paragraph + index === to.paragraph
    const start = index ? 0 : from.offset
    return { ...paragraph, runs: cut(paragraph.runs, start, isLast ? to.offset : Infinity) }
  })
}

function withoutNewPage(paragraph: Paragraph): Paragraph {
  if (!paragraph.look?.newPage) return paragraph
  const { newPage: _newPage, ...look } = paragraph.look
  return withParagraphLook(paragraph, look)
}

export function replaceText(
  story: Story,
  { from, to }: TextRange,
  added: Run[][],
): { story: Story; end: TextPosition } {
  const { paragraphs } = story
  const [first, last] = [paragraphs[from.paragraph], paragraphs[to.paragraph]]
  if (!first || !last) return { story, end: from }
  const before = cut(first.runs, 0, from.offset)
  const after = cut(last.runs, to.offset, Infinity)
  const joinsNext = !before.length && after.length > 0 && !added.flat().length && added.length < 2
  const host = joinsNext ? last : first
  const placed = (added.length ? added : [[]]).map((runs, index, all): Run[] => [
    ...(index ? [] : before),
    ...runs,
    ...(index === all.length - 1 ? after : []),
  ])
  const emptied = withLook({ text: '' }, lookBefore(story, from))
  const { photoId: _photoId, ...plainHost } = host
  const made = placed.map((runs, index) => ({
    ...(index ? withoutNewPage(plainHost) : plainHost),
    ...(!index && first.photoId && { photoId: first.photoId }),
    runs: tidyRuns(runs.length ? runs : [emptied]),
  }))
  const end = {
    paragraph: from.paragraph + made.length - 1,
    offset: wordsOf(placed.at(-1) ?? []).length - wordsOf(after).length,
  }
  return {
    story: {
      ...story,
      paragraphs: paragraphs.toSpliced(from.paragraph, to.paragraph - from.paragraph + 1, ...made),
    },
    end,
  }
}

export function lookBefore({ paragraphs }: Story, { paragraph, offset }: TextPosition) {
  const runs = paragraphs[paragraph]?.runs ?? []
  const [run] = offset ? cut(runs, offset - 1, offset) : runs
  return run?.look ?? {}
}

const partly = <T extends object>(look: T, of: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(look).filter(
      ([key, value]) => value !== undefined && !isSame(value, of[key as keyof T]),
    ),
  ) as Partial<T>

export const ownLook = (look: Partial<TextLook>, style: TextStyle): Partial<TextLook> =>
  partly({ ...style.text, ...look }, style.text)

function inParagraphs(
  story: Story,
  { from, to }: TextRange,
  change: (paragraph: Paragraph, start: number, end: number) => Paragraph,
): Story {
  return {
    ...story,
    paragraphs: story.paragraphs.map((paragraph, index) => {
      if (index < from.paragraph || index > to.paragraph) return paragraph
      const start = index === from.paragraph ? from.offset : 0
      const end = index === to.paragraph ? to.offset : lengthOf(paragraph)
      return change(paragraph, start, end)
    }),
  }
}

function changeRuns(story: Story, range: TextRange, change: (run: Run, styleId: Id) => Run): Story {
  return inParagraphs(story, range, (paragraph, start, end) => {
    const { runs, styleId } = paragraph
    const inside = lengthOf(paragraph)
      ? cut(runs, start, end)
      : [{ text: '', look: runs[0]?.look ?? {} }]
    return {
      ...paragraph,
      runs: tidyRuns([
        ...cut(runs, 0, start),
        ...inside.map((run) => change(run, styleId)),
        ...cut(runs, end, Infinity),
      ]),
    }
  })
}

export const changeLook = (
  story: Story,
  styles: Styles,
  range: TextRange,
  values: Partial<TextLook>,
): Story =>
  changeRuns(story, range, (run, styleId) => {
    const style = styles[styleId]
    return style ? withLook(run, ownLook({ ...run.look, ...values }, style)) : run
  })

const withParagraphLook = (
  { look: _look, ...paragraph }: Paragraph,
  look: Partial<ParagraphLook>,
): Paragraph => (Object.keys(look).length ? { ...paragraph, look } : paragraph)

export const changeParagraphs = (
  story: Story,
  styles: Styles,
  range: TextRange,
  values: Partial<ParagraphLook>,
): Story =>
  inParagraphs(story, range, (paragraph) => {
    const style = styles[paragraph.styleId]?.paragraph
    if (!style) return paragraph
    return withParagraphLook(paragraph, partly({ ...style, ...paragraph.look, ...values }, style))
  })

export const setStyle = (story: Story, range: TextRange, styleId: Id): Story =>
  inParagraphs(story, range, (paragraph) => ({ ...paragraph, styleId }))

export const clearLook = (story: Story, range: TextRange): Story =>
  inParagraphs(changeRuns(story, range, lookless), range, (paragraph) =>
    withParagraphLook(paragraph, {}),
  )

export type SharedLook = {
  styleId: Id | null
  text: Partial<TextLook>
  paragraph: Partial<ParagraphLook>
  isChanged: boolean
}

const shared = <T extends object>(looks: T[]): Partial<T> => {
  const [first, ...rest] = looks
  return Object.fromEntries(
    Object.entries(first ?? {}).filter(([key, value]) =>
      rest.every((look) => isSame(look[key as keyof T], value)),
    ),
  ) as Partial<T>
}

export function sharedLook(
  styles: Styles,
  parts: { story: Story; range: TextRange }[],
): SharedLook {
  const paragraphs = parts.flatMap(({ story, range }) =>
    textIn(story, range).map((paragraph, index) => {
      if (paragraph.runs.length) return paragraph
      const { paragraph: at, offset } = range.from
      const position = { paragraph: at + index, offset: index ? 0 : offset }
      return { ...paragraph, runs: [{ text: '', look: lookBefore(story, position) }] }
    }),
  )
  const styled = paragraphs.flatMap((paragraph) => {
    const style = styles[paragraph.styleId]
    return style ? [{ paragraph, style }] : []
  })
  return {
    styleId: shared(paragraphs.map(({ styleId }) => ({ styleId }))).styleId ?? null,
    text: shared(
      styled.flatMap(({ paragraph, style }) =>
        paragraph.runs.map(({ look }) => ({ ...style.text, ...look })),
      ),
    ),
    paragraph: shared(
      styled.map(({ paragraph, style }) => ({ ...style.paragraph, ...paragraph.look })),
    ),
    isChanged: paragraphs.some(
      ({ look, runs }) => look || runs.some((run) => Object.keys(run.look ?? {}).length),
    ),
  }
}

export function stepFrom(
  { paragraphs }: Story,
  { paragraph, offset }: TextPosition,
  by: -1 | 1,
  unit: 'character' | 'word',
): TextPosition {
  const host = paragraphs[paragraph]
  const text = host ? paragraphText(host) : ''
  if (by < 0 ? !offset : offset >= text.length) {
    const next = paragraphs[paragraph + by]
    if (!next) return { paragraph, offset }
    return { paragraph: paragraph + by, offset: by < 0 ? lengthOf(next) : 0 }
  }
  if (unit === 'character') {
    const ends = Array.from(graphemes.segment(text), ({ index, segment }) => index + segment.length)
    const stops = [0, ...ends]
    const found = by < 0 ? stops.findLast((at) => at < offset) : stops.find((at) => at > offset)
    return { paragraph, offset: found ?? offset }
  }
  const parts = Array.from(words.segment(text)).filter(({ segment }) => segment.trim())
  const starts = [0, ...parts.map(({ index }) => index), text.length]
  const found = by < 0 ? starts.findLast((at) => at < offset) : starts.find((at) => at > offset)
  return { paragraph, offset: found ?? offset }
}

export function wordAt({ paragraphs }: Story, { paragraph, offset }: TextPosition): TextRange {
  const host = paragraphs[paragraph]
  const text = host ? paragraphText(host) : ''
  const found = words.segment(text).containing(Math.min(offset, Math.max(0, text.length - 1)))
  const start = found?.index ?? 0
  return {
    from: { paragraph, offset: start },
    to: { paragraph, offset: start + (found?.segment.length ?? 0) },
  }
}
