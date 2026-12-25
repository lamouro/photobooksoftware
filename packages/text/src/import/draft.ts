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
type Open = Kind & { runs: { text: string; marks: Marks }[]; newPage: boolean; picture?: number }

const boldWeight = 700
const unwanted = /(?![\t\n])[\p{Cc}\ufffc\u00ad]/gu

export class UnreadableText extends Error {}

const lookOf = ({ bold, italic, underline, capitals, baseline }: Marks): Partial<TextLook> => ({
  ...(bold && { weight: boldWeight }),
  ...(italic && { italic }),
  ...(underline && { underline }),
  ...(capitals && { capitals }),
  ...(baseline && baseline !== 'normal' && { baseline }),
})

const fresh = (): Open => ({ runs: [], newPage: false })

export class Draft {
  readonly leftOut: ImportedText['leftOut'] = {}
  private readonly pictures: Uint8Array[] = []
  private readonly done: Open[] = []
  private parts: Open[] = []
  private open = fresh()

  skip(what: LeftOut): void {
    this.leftOut[what] = (this.leftOut[what] ?? 0) + 1
  }

  write(text: string, marks: Marks = {}): void {
    const kept = text.replaceAll(unwanted, '')
    if (kept) this.open.runs.push({ text: kept, marks })
  }

  addPicture(bytes: Uint8Array): void {
    if (this.open.picture !== undefined) this.split()
    const known = this.pictures.indexOf(bytes)
    this.open.picture = known < 0 ? this.pictures.push(bytes) - 1 : known
  }

  startPage(): void {
    if (this.hasContent(this.open)) this.split()
    this.open.newPage = true
  }

  endParagraph(kind: Kind = {}): void {
    const { newPage } = this.open
    const isOnlyBreak = newPage && !this.hasContent(this.open)
    const parts = isOnlyBreak ? this.parts : [...this.parts, this.open]
    this.done.push(...parts.map((part) => ({ ...part, ...kind })))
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
    return { paragraphs, pictures: this.pictures, leftOut: this.leftOut }
  }

  private split(): void {
    this.parts.push(this.open)
    this.open = fresh()
  }

  private hasContent = ({ runs, picture }: Open) =>
    picture !== undefined || runs.some(({ text }) => text.trim())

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
