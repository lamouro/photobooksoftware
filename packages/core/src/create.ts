import type { Book, BookSpec, Id, Page, ParagraphLook, TextLook, TextStyle, Wall } from './book.ts'
import { startingGuides } from './guides.ts'
import { inSteps, isNotebook, pageLimits } from './limits.ts'
import { toPoints } from './units.ts'
import { startingNotebook } from './notebook.ts'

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

const startingWall: Wall = {
  edge: 'wrap',
  depth: toPoints(1.5, 'in'),
  turn: toPoints(0.5, 'in'),
  color: { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 },
}

const magazineStyles = (): TextStyle[] => [
  style(
    'masthead',
    'Masthead',
    64,
    { family: sans, weight: 700, letterSpacing: -1 },
    { align: 'center', lineSpacing: 1.1 },
  ),
  style('issue', 'Issue', 11, { family: sans, weight: 700 }),
  style('pull-quote', 'Pull quote', 22, { italic: true }, { lineSpacing: 1.25 }),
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

export const blankPages = (count: number): Page[] =>
  Array.from({ length: count }, () => blankPage())

export function createBook(
  spec: BookSpec,
  { title = '', author = '' }: { title?: string; author?: string } = {},
): Book {
  const now = new Date()
  const isMagazine = spec.size === 'magazine'
  const styles = [...startingStyles(), ...(isMagazine ? magazineStyles() : [])]
  return {
    id: newId(),
    title: title.trim() || 'Untitled book',
    subtitle: '',
    author,
    createdAt: now.toISOString(),
    changedAt: now.toISOString(),
    spec,
    theme: null,
    styles: Object.fromEntries(styles.map((item) => [item.id, item])),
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
    pages: Array.from({ length: inSteps(spec, pageLimits(spec).least) }, (_, order) => ({
      ...blankPage(),
      order,
    })),
    ...(spec.size === 'wall' && { wall: startingWall }),
    ...(isNotebook(spec.size) && { notebook: startingNotebook() }),
    ...(isMagazine && {
      issue: {
        number: 'Issue 1',
        date: now.toLocaleDateString('en', { month: 'long', year: 'numeric' }),
      },
      insideCovers: { front: blankPage('inside'), back: blankPage('inside') },
    }),
  }
}
