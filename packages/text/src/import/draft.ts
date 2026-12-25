import type { Paragraph, ParagraphLook, Run, TextLook } from '@photobook/core'

export type LeftOut =
  | 'tables'
  | 'notes'
  | 'comments'
  | 'headers'
  | 'pictures'
  | 'drawings'
  | 'textBoxes'
  | 'equations'
  | 'links'
  | 'contents'
  | 'deleted'
  | 'symbols'
export type ImportedText = {
  paragraphs: Paragraph[]
  pictures: Uint8Array[]
  leftOut: Partial<Record<LeftOut, number>>
}
export type Marks = {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  capitals?: boolean
  baseline?: TextLook['baseline']
}
type Kind = {
  styleId?: string
  level?: number | null
  align?: ParagraphLook['align'] | null
  list?: ParagraphLook['list']
}
type Open = Kind & {
  runs: { text: string; marks: Marks }[]
  hasWords: boolean
  newPage: boolean
  picture?: number
}

const boldWeight = 700
const mostText = 8_000_000
const weights = { run: 8, paragraph: 20 }
const unwanted = /(?![\t\n])[\p{Cc}\ufffc\u00ad]/gu

export class UnreadableText extends Error {}
export class TooMuchText extends Error {}

const lookOf = ({ bold, italic, underline, capitals, baseline }: Marks): Partial<TextLook> => ({
  ...(bold && { weight: boldWeight }),
  ...(italic && { italic }),
  ...(underline && { underline }),
  ...(capitals && { capitals }),
  ...(baseline && baseline !== 'normal' && { baseline }),
})

const fresh = (): Open => ({ runs: [], hasWords: false, newPage: false })

export class Draft {
  readonly leftOut: ImportedText['leftOut'] = {}
  private readonly pictures = new Map<Uint8Array, number>()
  private readonly done: Open[] = []
  private parts: Open[] = []
  private open = fresh()
  private weight = 0

  skip(what: LeftOut): void {
    this.leftOut[what] = (this.leftOut[what] ?? 0) + 1
  }

  write(text: string, marks: Marks = {}): void {
    const kept = text.replaceAll(unwanted, '')
    if (!kept) return
    this.weigh(kept.length + weights.run)
    this.open.runs.push({ text: kept, marks })
    this.open.hasWords ||= kept.trim() !== ''
  }

  addPicture(bytes: Uint8Array): void {
    if (this.open.picture !== undefined) this.split()
    this.open.picture = this.pictures.get(bytes) ?? this.pictures.size
    this.pictures.set(bytes, this.open.picture)
  }

  startPage(): void {
    if (this.hasContent(this.open)) this.split()
    this.open.newPage = true
  }

  endParagraph(kind: Kind = {}): void {
    this.weigh(weights.paragraph)
    const { newPage } = this.open
    const isOnlyBreak = newPage && !this.hasContent(this.open)
    const parts = isOnlyBreak ? this.parts : [...this.parts, this.open]
    for (const part of parts) this.done.push({ ...part, ...kind })
    this.parts = []
    this.open = { ...fresh(), newPage: isOnlyBreak }
  }

  finish(kind: Kind = {}): ImportedText {
    if (this.parts.length || this.hasContent(this.open)) this.endParagraph(kind)
    while (this.done.length && !this.hasContent(this.done.at(-1)!)) this.done.pop()
    const chapterLevel = this.done.reduce(
      (least, { level }) => Math.min(least, level ?? least),
      Infinity,
    )
    const paragraphs = this.done.map((each) => this.paragraph(each, chapterLevel))
    return { paragraphs, pictures: [...this.pictures.keys()], leftOut: this.leftOut }
  }

  private weigh(more: number): void {
    this.weight += more
    if (this.weight > mostText) throw new TooMuchText('This file has too much text')
  }

  private split(): void {
    this.weigh(weights.paragraph)
    this.parts.push(this.open)
    this.open = fresh()
  }

  private hasContent = ({ hasWords, picture }: Open) => hasWords || picture !== undefined

  private paragraph(from: Open, chapterLevel: number): Paragraph {
    const { runs, level, align, list, newPage, picture } = from
    const isHeading = typeof level === 'number' && this.hasContent(from)
    const isChapter = isHeading && level === chapterLevel
    const styleId = isHeading ? (isChapter ? 'chapter' : 'heading') : (from.styleId ?? 'body')
    const look: Partial<ParagraphLook> = {
      ...(align && align !== 'left' && { align }),
      ...(list && list !== 'none' && { list }),
      ...((newPage || isChapter) && { newPage: true }),
    }
    const joined: Run[] = []
    for (const { text, marks } of runs) {
      const own = lookOf(isHeading ? { ...marks, bold: false } : marks)
      const last = joined.at(-1)
      if (last && 'text' in last && JSON.stringify(last.look ?? {}) === JSON.stringify(own))
        joined[joined.length - 1] = { ...last, text: last.text + text }
      else joined.push({ text, ...(Object.keys(own).length && { look: own }) })
    }
    return {
      styleId,
      ...(Object.keys(look).length && { look }),
      runs: joined,
      ...(picture !== undefined && { photoId: `${picture}` }),
    }
  }
}
