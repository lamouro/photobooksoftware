import {
  applyCommands,
  blankPage,
  type Book,
  type BookSpec,
  createBook,
  type Layout,
  type Photo,
  spreadsOf,
  type Theme,
} from '@photobook/core'
import { applyLayout, applyTheme, layouts, scorePhotos } from '@photobook/layouts'
import { standIns } from '../pages/stand-ins.ts'
import type { Scene } from '../pages/draw.ts'

const pages = ['words', 'photos', 'last'].map((id, order) => ({
  ...blankPage(),
  id: `sample-${id}`,
  order: order + 1,
}))
const front = { ...blankPage(), id: 'sample-front' }
const photosIn = ({ slots }: Layout) => slots.filter(({ kind }) => kind === 'photo').length

export function bestPhotos(all: Book['photos']): Photo[] {
  const own = Object.values(all).filter(({ hidden }) => !hidden)
  const scores = scorePhotos(own)
  const best = own.toSorted((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
  return best.length ? best.slice(0, 4) : standIns
}

export const sampleBook = (spec: BookSpec, photos: Photo[]): Book => ({
  ...createBook(spec),
  photos: Object.fromEntries(photos.map((photo) => [photo.id, photo])),
  pages: [front, ...pages],
})

export function themeScene(sample: Book, theme: Theme): Scene {
  const own = theme.layoutIds.flatMap(
    (id) => layouts.find((layout) => layout.id === id && layout.kind === 'page') ?? [],
  )
  const count = Math.min(3, Object.keys(sample.photos).length)
  const layout =
    own.find((item) => photosIn(item) > 1 && photosIn(item) <= count) ??
    own.find((item) => photosIn(item) === 1) ??
    layouts.find(({ id }) => id === 'one-page')
  const words = layouts.find(({ id }) => id === 'chapter-opener')
  const chapters = [{ id: 'sample', name: theme.name, startPageId: 'sample-words' }]
  let book = applyCommands({ ...sample, chapters }, applyTheme({ ...sample, chapters }, theme, []))
  if (words) book = applyCommands(book, applyLayout(book, 'sample-words', words).commands)
  if (layout) {
    const photoIds = Object.keys(sample.photos)
    book = applyCommands(book, applyLayout(book, 'sample-photos', layout, { photoIds }).commands)
  }
  return { book, spread: spreadsOf(book)[1]! }
}
