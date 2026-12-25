import {
  type Book,
  type BookSpec,
  createBook,
  type Id,
  type Photo,
  type PrinterProfile,
} from '@photobook/core'

export const profile: PrinterProfile = {
  id: 'generic',
  name: 'Generic print shop',
  exportedPage: null,
  bleed: { top: 9, bottom: 9, outside: 9, inside: 0 },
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
}

const spec = (size: BookSpec['size'], width: number, height: number): BookSpec => ({
  size,
  trim: { width, height },
  cover: 'softcover',
  paper: 'standard',
  profile,
})

export const shapes = {
  square: spec('7x7', 486, 477.36),
  portrait: spec('8x10', 576, 720),
  landscape: spec('10x8', 684, 576),
}

const sizes = [
  [6000, 4000],
  [4032, 3024],
  [3024, 4032],
  [6000, 4000],
  [4000, 6000],
  [4032, 3024],
  [4032, 3024],
  [3024, 4032],
]

export function samplePhoto(index: number, change: Partial<Photo> = {}): Photo {
  const [width = 0, height = 0] = sizes[(index * 5 + Math.floor(index / 7)) % sizes.length] ?? []
  return {
    id: `photo-${index}`,
    fingerprint: index.toString(16).padStart(64, '0'),
    name: `IMG_${String(index).padStart(4, '0')}.jpg`,
    sourceKind: 'file',
    sourcePath: null,
    width,
    height,
    takenAt: null,
    dateFrom: null,
    location: null,
    caption: '',
    rating: 0,
    favorite: false,
    hidden: false,
    analysis: null,
    ...change,
  }
}

const recordOf = (photos: Photo[]) => Object.fromEntries(photos.map((photo) => [photo.id, photo]))

export const sampleBook = (
  shape: BookSpec = shapes.portrait,
  photos = Array.from({ length: 40 }, (_, index) => samplePhoto(index)),
): Book => ({
  ...createBook(shape, { title: 'A Summer by the Sea', author: 'Sample Author' }),
  photos: recordOf(photos),
})

export const pageId = (book: Book, index: number): Id => {
  const page = book.pages[index]
  if (!page) throw new Error(`There is no page ${index}`)
  return page.id
}
