import type {
  FieldName,
  Id,
  Paragraph,
  ParagraphLook,
  Story,
  TextLook,
  TextStyle,
} from '@photobook/core'

export type FieldValues = Partial<Record<FieldName, string>>
export type ResolvedSpan = { text: string; look: TextLook }
export type ResolvedParagraph = {
  look: ParagraphLook
  marker: string | null
  spans: ResolvedSpan[]
}
export type SourcedParagraph = ResolvedParagraph & { text: string; offsets: number[] }

function resolveParagraph(
  { styleId, look, runs }: Paragraph,
  styles: Record<Id, TextStyle>,
  fields: FieldValues,
): Omit<SourcedParagraph, 'marker'> {
  const style = styles[styleId]
  if (!style) throw new Error(`There is no text style ${styleId}`)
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

export function resolveStory(
  story: Story,
  styles: Record<Id, TextStyle>,
  fields: FieldValues,
): SourcedParagraph[] {
  let number = 0
  return story.paragraphs.map((paragraph) => {
    const resolved = resolveParagraph(paragraph, styles, fields)
    const { list } = resolved.look
    number = list === 'number' ? number + 1 : 0
    const marker = { none: null, bullet: '•', number: `${number}.` }[list]
    return { ...resolved, marker }
  })
}
