import type { Book, BookSpec, Id, Page, ParagraphLook, TextLook, TextStyle } from './book.ts'
import { startingGuides } from './guides.ts'
import { pageLimits } from './limits.ts'

declare const crypto: { randomUUID: () => Id }

export const newId = (): Id => crypto.randomUUID()

const serif = 'PT Serif'
const sans = 'Lato'

const style = (
  id: Id,
  name: string,
  size: number,
  text: Partial<TextLook> = {},
  paragraph: Partial<ParagraphLook> = {},
): TextStyle => ({
  id,
  name,
  text: {
    family: serif,
    weight: 400,
    italic: false,
    size,
    color: { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 },
    underline: false,
    capitals: false,
    baseline: 'normal',
    letterSpacing: 0,
    ...text,
  },
  paragraph: {
    align: 'left',
    lineSpacing: 1.4,
    spaceBefore: 0,
    spaceAfter: 0,
    firstLineIndent: 0,
    list: 'none',
    ...paragraph,
  },
})

export const startingStyles = (): TextStyle[] => [
  style('title', 'Title', 36, { weight: 700 }, { align: 'center', lineSpacing: 1.2 }),
  style('subtitle', 'Subtitle', 18, {}, { align: 'center' }),
  style('chapter', 'Chapter', 28, { weight: 700 }, { lineSpacing: 1.2 }),
  style('heading', 'Heading', 16, { family: sans, weight: 700 }, { spaceAfter: 6 }),
  style('body', 'Body', 11, {}, { spaceAfter: 6 }),
  style('caption', 'Caption', 9, { family: sans }),
  style('quote', 'Quote', 14, { italic: true }, { align: 'center' }),
  style('page-number', 'Page number', 9, { family: sans }),
]

export const blankPage = (kind: Page['kind'] = 'page'): Page => ({
  id: newId(),
  kind,
  order: 0,
  layoutId: null,
  background: null,
  locked: false,
  numberHidden: false,
  objects: [],
})

export function createBook(
  spec: BookSpec,
  { title = '', author = '' }: { title?: string; author?: string } = {},
): Book {
  const now = new Date().toISOString()
  return {
    id: newId(),
    title: title.trim() || 'Untitled book',
    subtitle: '',
    author,
    createdAt: now,
    changedAt: now,
    spec,
    theme: null,
    styles: Object.fromEntries(startingStyles().map((item) => [item.id, item])),
    stories: {},
    photos: {},
    albums: [],
    chapters: [],
    notes: [],
    pageNumbers: {
      shown: false,
      position: 'outside',
      edge: 'bottom',
      start: 1,
      styleId: 'page-number',
    },
    guides: startingGuides,
    cover: blankPage('cover'),
    pages: Array.from({ length: pageLimits(spec).least }, (_, order) => ({
      ...blankPage(),
      order,
    })),
  }
}
