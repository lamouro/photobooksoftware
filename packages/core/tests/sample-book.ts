import {
  applyCommands,
  blankPage,
  type Book,
  type BookSpec,
  type Color,
  createBook,
  type Crop,
  type Id,
  newId,
  type Photo,
  type PhotoFrame,
  type Story,
  type TextBox,
} from '../src/index.ts'

export const spec: BookSpec = {
  size: '8x10',
  trim: { width: 576, height: 720 },
  cover: 'hardcover',
  paper: 'standard',
  profile: {
    id: 'generic',
    name: 'Generic print shop',
    exportedPage: null,
    bleed: { top: 9, bottom: 9, outside: 9, inside: 9 },
    safeMargin: 18,
    hardcoverSafeMargin: 72,
    exportedCover: null,
    spineWidth: null,
    flapWidth: null,
    hingeWidth: null,
    coverWrap: null,
    enteredFor: null,
    color: 'cmyk',
    pageFileLimit: 2_000_000_000,
    coverFileLimit: 90_000_000,
    spreads: false,
    cropMarks: false,
  },
}

export const black: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
export const crop: Crop = {
  x: 0.5,
  y: 0.5,
  zoom: 1,
  angle: 0,
  quarterTurns: 0,
  flipX: false,
  flipY: false,
  fit: 'cover',
}

const base = {
  x: 10,
  y: 20,
  width: 200,
  height: 150,
  angle: 0,
  groupId: null,
  locked: false,
  hidden: false,
  name: null,
}

export const photoRecord = (fingerprint: string, change: Partial<Photo> = {}): Photo => ({
  id: newId(),
  fingerprint,
  name: `${fingerprint.slice(0, 8)}.jpg`,
  sourceKind: 'file',
  sourcePath: null,
  width: 4000,
  height: 3000,
  takenAt: '2024-07-01T12:00:00',
  dateFrom: 'photo',
  location: null,
  caption: '',
  rating: 0,
  favorite: false,
  hidden: false,
  analysis: null,
  ...change,
})

export const photoFrame = (photoId: Id | null, change: Partial<PhotoFrame> = {}): PhotoFrame => ({
  ...base,
  id: newId(),
  kind: 'photo',
  photoId,
  crop,
  shape: 'rectangle',
  cornerRadius: 0,
  border: null,
  shadow: null,
  look: { filter: 'none', brightness: 0, contrast: 0, warmth: 0, saturation: 0, enhance: 0 },
  background: null,
  captionId: null,
  ...change,
})

export const textBox = (storyId: Id): TextBox => ({
  ...base,
  id: newId(),
  kind: 'text',
  storyId,
  verticalAlign: 'top',
  inset: 0,
  background: null,
  columns: 1,
  columnGap: 12,
})

export const storyOf = (text: string, id = newId()): Story => ({
  id,
  paragraphs: [
    { styleId: 'body', runs: [{ text }, { field: 'pageNumber', look: { italic: true } }] },
  ],
})

export const pageId = (book: Book, index: number): Id => book.pages[index]!.id

export function sampleBook(): Book {
  const book = createBook(spec, { title: 'Summer “24”', author: 'Zoë 🙂' })
  const photos = Array.from({ length: 12 }, (_, index) =>
    photoRecord(index.toString(16).padStart(64, '0')),
  )
  const stories = [storyOf('A caption'), storyOf('Line one\nLine\u0000 two \ud800')]
  const caption = textBox(stories[0]!.id)
  return applyCommands(book, [
    { type: 'putPhotos', photos },
    { type: 'putStories', stories },
    {
      type: 'changeBook',
      values: {
        albums: [{ id: newId(), name: 'Beach', photoIds: photos.slice(0, 5).map(({ id }) => id) }],
        chapters: [{ id: newId(), name: 'One', startPageId: pageId(book, 2) }],
        notes: [{ id: newId(), pageId: pageId(book, 3), text: 'Check this' }],
        theme: {
          id: 'plain',
          name: 'Plain',
          colors: [black, { space: 'rgb', r: 255, g: 254, b: 1 }],
          background: { kind: 'pattern', pattern: 'dots', colors: [black] },
          frame: {
            shape: 'rounded',
            cornerRadius: 5,
            border: { width: 1, color: black, position: 'inside' },
            shadow: { kind: 'soft', opacity: 0.5 },
          },
          gap: 9,
          layoutIds: ['grid-4'],
        },
      },
    },
    {
      type: 'addObjects',
      pageId: pageId(book, 0),
      objects: [photoFrame(photos[0]!.id, { captionId: caption.id }), caption],
    },
    {
      type: 'addObjects',
      pageId: book.cover.id,
      objects: [
        textBox(stories[1]!.id),
        { ...base, id: newId(), kind: 'line', color: black, thickness: 1 },
        { ...base, id: newId(), kind: 'shape', shape: 'oval', fill: black, border: null },
      ],
    },
    {
      type: 'changePage',
      pageId: pageId(book, 4),
      values: { background: { kind: 'photo', photoId: photos[1]!.id, fade: 0.3, crop } },
    },
  ])
}

export const twoPages = () => [blankPage(), blankPage()]
