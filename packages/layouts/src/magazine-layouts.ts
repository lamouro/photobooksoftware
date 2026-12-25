import { caption, field, fullBleed, grid, makeLayouts, photo, text } from './slots.ts'

const front = { on: 'front' } as const
const three = { columns: 3 } as const
const quoted = { verticalAlign: 'middle', align: 'center' } as const

export const mastheadCover = makeLayouts('cover', {
  'cover-masthead': [
    'Masthead',
    field('bookTitle', 'masthead', [0, 0, 1, 0.14], front),
    field('issueNumber', 'issue', [0, 0.14, 0.5, 0.04], { ...front, align: 'left' }),
    field('issueDate', 'issue', [0.5, 0.14, 0.5, 0.04], { ...front, align: 'right' }),
    fullBleed([0, 0.2, 1, 0.8], front),
  ],
})

export const magazinePages = makeLayouts('page', {
  'magazine-opening': [
    'Feature opening',
    fullBleed([0, 0, 1, 0.5]),
    text('title', [0, 0.52, 1, 0.12], { align: 'left' }),
    text('subtitle', [0, 0.65, 1, 0.07], { align: 'left' }),
    text('body', [0, 0.74, 1, 0.26], three),
  ],
  'magazine-two': [
    'Two columns of text',
    text('chapter', [0, 0, 1, 0.08]),
    text('body', [0, 0.1, 1, 0.9], { columns: 2 }),
  ],
  'magazine-three': [
    'Three columns of text',
    text('chapter', [0, 0, 1, 0.08]),
    text('body', [0, 0.1, 1, 0.9], three),
  ],
  'magazine-four': [
    'Photo over four columns',
    photo([0, 0, 1, 0.44]),
    caption(0, [0, 0.45, 1, 0.03]),
    text('heading', [0, 0.5, 1, 0.05]),
    text('body', [0, 0.56, 1, 0.44], { columns: 4 }),
  ],
  'magazine-side': [
    'Photo across two of three columns',
    text('chapter', [0, 0, 1 / 3, 0.14]),
    text('body', [0, 0.16, 1 / 3, 0.84]),
    fullBleed([1 / 3, 0, 2 / 3, 0.52]),
    text('body', [1 / 3, 0.55, 2 / 3, 0.45], { columns: 2 }),
  ],
  'magazine-quote': [
    'Pull quote between columns',
    text('body', [0, 0, 1, 0.38], three),
    text('pull-quote', [0.08, 0.41, 0.84, 0.18], quoted),
    text('body', [0, 0.62, 1, 0.38], three),
  ],
  'magazine-quote-side': [
    'Pull quote beside text',
    text('pull-quote', [0, 0, 1 / 3, 0.5], { verticalAlign: 'middle' }),
    photo([0, 0.52, 1 / 3, 0.48]),
    text('body', [1 / 3, 0, 2 / 3, 1], { columns: 2 }),
  ],
  'magazine-quote-photo': [
    'Pull quote on a full photo',
    fullBleed([0, 0, 1, 1]),
    text('pull-quote', [0.1, 0.68, 0.8, 0.22], { ...quoted, panel: true, overlaps: true }),
  ],
  'magazine-interview': [
    'Interview',
    photo([0, 0, 0.5, 0.48]),
    text('chapter', [0.5, 0, 0.5, 0.14]),
    text('body', [0.5, 0.16, 0.5, 0.32]),
    text('body', [0, 0.52, 1, 0.48], { columns: 2 }),
  ],
  'magazine-strip': [
    'Four photos over four columns',
    ...grid(4, 1, [0, 0, 1, 0.26]),
    text('heading', [0, 0.28, 1, 0.05]),
    text('body', [0, 0.34, 1, 0.66], { columns: 4 }),
  ],
  'magazine-news': [
    'Three short stories',
    ...[0, 1, 2].flatMap((column) => [
      photo([column / 3, 0, 1 / 3, 0.28]),
      text('heading', [column / 3, 0.3, 1 / 3, 0.08]),
      text('body', [column / 3, 0.39, 1 / 3, 0.61]),
    ]),
  ],
  'magazine-contents': [
    'In this issue',
    text('chapter', [0, 0, 1, 0.08]),
    field('contents', 'body', [0, 0.1, 0.5, 0.86]),
    ...grid(1, 3, [0.5, 0.1, 0.5, 0.86]),
    field('issueNumber', 'issue', [0, 0.97, 0.5, 0.03]),
    field('issueDate', 'issue', [0.5, 0.97, 0.5, 0.03], { align: 'right' }),
  ],
})
