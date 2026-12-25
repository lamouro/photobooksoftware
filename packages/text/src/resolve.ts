import type { FieldName, Paragraph, ParagraphLook, TextLook, TextStyle } from '@photobook/core'

export type FieldValues = Partial<Record<FieldName, string>>
export type ResolvedSpan = { text: string; look: TextLook }
export type ResolvedParagraph = {
  look: ParagraphLook
  marker: string | null
  spans: ResolvedSpan[]
}
export type SourcedParagraph = ResolvedParagraph & { text: string; offsets: number[] }

export function resolveParagraph(
  { look, runs }: Paragraph,
  style: TextStyle,
  fields: FieldValues,
): Omit<SourcedParagraph, 'marker'> {
  const spans: ResolvedSpan[] = []
  const offsets: number[] = []
  let text = ''
  for (const run of runs) {
    const spanLook = { ...style.text, ...run.look }
    const cased = (part: string) => (spanLook.capitals ? part.toUpperCase() : part)
    const start = text.length
    if ('field' in run) {
      offsets.push(text.length)
      text += cased(fields[run.field] ?? '')
    } else {
      for (const character of run.text) {
        for (let unit = 0; unit < character.length; unit++) offsets.push(text.length + unit)
        text += cased(character)
      }
    }
    spans.push({ text: text.slice(start), look: spanLook })
  }
  offsets.push(text.length)
  if (!spans.length) spans.push({ text: '', look: style.text })
  return { look: { ...style.paragraph, ...look }, spans, text, offsets }
}

export const markerFor = (list: ParagraphLook['list'], number: number): string | null =>
  ({ none: null, bullet: '•', number: `${number}.` })[list]
