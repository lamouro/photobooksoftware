import { applyCommands, createBook, newId, type Photo } from '@photobook/core'
import { expect, test } from 'vitest'
import {
  crop,
  pageId,
  photoFrame,
  photoRecord,
  spec,
} from '../../../../../packages/core/tests/sample-book.ts'
import { everything, type Filters, selectPhotos, type Sort, usesOf } from './select.ts'

const analysis = { sharpness: 0.9, brightness: 0.5, lookalike: '', faces: [] }
const list: Photo[] = [
  photoRecord('a1', { name: 'IMG_10.jpg', rating: 5, favorite: true, addedAt: '2026-01-03' }),
  photoRecord('a2', {
    name: 'IMG_9.jpg',
    takenAt: '2024-07-02T09:00:00',
    width: 3000,
    height: 4000,
    rating: 3,
    addedAt: '2026-01-01',
    tags: ['Seaside'],
    analysis: { ...analysis, lookalike: 'one' },
  }),
  photoRecord('a3', {
    name: 'scan.tif',
    takenAt: null,
    width: 150,
    height: 900,
    sourceKind: 'google',
    addedAt: '2026-01-02',
    analysis: { ...analysis, sharpness: 0.1, lookalike: 'one' },
  }),
  photoRecord('a4', {
    name: 'square.png',
    takenAt: '2023-12-31T23:59:59+11:00',
    width: 500,
    height: 500,
    hidden: true,
    analysis: { ...analysis, lookalike: 'two' },
  }),
]
const [first, second, third, fourth] = list.map(({ id }) => id)

const empty = createBook(spec)
const book = applyCommands(empty, [
  { type: 'putPhotos', photos: list },
  {
    type: 'changeBook',
    values: { albums: [{ id: newId(), name: 'Grandma visit', photoIds: [first!, third!] }] },
  },
  {
    type: 'addObjects',
    pageId: pageId(empty, 2),
    objects: [photoFrame(first!), photoFrame(first!), photoFrame(null)],
  },
  {
    type: 'changePage',
    pageId: empty.cover.id,
    values: { background: { kind: 'photo', photoId: second!, fade: 0, crop } },
  },
])
const uses = usesOf(book)
const byName: Sort = { by: 'name', descending: false }
const pick = (filters: Partial<Filters>, sort = byName) =>
  selectPhotos(book, uses, { ...everything, ...filters }, sort).map(({ name }) => name)

test('uses are counted on pages, on the cover and as backgrounds', () => {
  expect(uses.get(first!)).toEqual([pageId(book, 2), pageId(book, 2)])
  expect(uses.get(second!)).toEqual([book.cover.id])
  expect(uses.has(third!)).toBe(false)
})

test('photos sort by date, name, date added and rating in both directions', () => {
  expect(pick({})).toEqual(['IMG_9.jpg', 'IMG_10.jpg', 'scan.tif'])
  expect(pick({}, { by: 'name', descending: true })).toEqual([
    'scan.tif',
    'IMG_10.jpg',
    'IMG_9.jpg',
  ])
  expect(pick({}, { by: 'taken', descending: false })).toEqual([
    'IMG_10.jpg',
    'IMG_9.jpg',
    'scan.tif',
  ])
  expect(pick({}, { by: 'taken', descending: true })).toEqual([
    'IMG_9.jpg',
    'IMG_10.jpg',
    'scan.tif',
  ])
  expect(pick({}, { by: 'added', descending: false })).toEqual([
    'IMG_9.jpg',
    'scan.tif',
    'IMG_10.jpg',
  ])
  expect(pick({}, { by: 'rating', descending: true })).toEqual([
    'IMG_10.jpg',
    'IMG_9.jpg',
    'scan.tif',
  ])
})

test('each filter picks the right photos', () => {
  const albumId = book.albums[0]!.id
  expect(pick({ use: 'used' })).toEqual(['IMG_9.jpg', 'IMG_10.jpg'])
  expect(pick({ use: 'unused' })).toEqual(['scan.tif'])
  expect(pick({ favorites: true })).toEqual(['IMG_10.jpg'])
  expect(pick({ rating: 3 })).toEqual(['IMG_9.jpg', 'IMG_10.jpg'])
  expect(pick({ rating: 4 })).toEqual(['IMG_10.jpg'])
  expect(pick({ small: true })).toEqual(['scan.tif'])
  expect(pick({ blurry: true })).toEqual(['scan.tif'])
  expect(pick({ lookalikes: true, hidden: true })).toEqual(['IMG_9.jpg', 'scan.tif'])
  expect(pick({ source: 'google' })).toEqual(['scan.tif'])
  expect(pick({ shape: 'portrait' })).toEqual(['IMG_9.jpg', 'scan.tif'])
  expect(pick({ shape: 'landscape' })).toEqual(['IMG_10.jpg'])
  expect(pick({ hidden: true })).toContain('square.png')
  expect(pick({ albumId })).toEqual(['IMG_10.jpg', 'scan.tif'])
  expect(pick({ albumId: 'gone' })).toHaveLength(3)
  expect(fourth).toBeTruthy()
})

test('a date range includes both days and leaves out photos without a date', () => {
  expect(pick({ from: '2024-07-01', to: '2024-07-01' })).toEqual(['IMG_10.jpg'])
  expect(pick({ from: '2024-07-02' })).toEqual(['IMG_9.jpg'])
  expect(pick({ to: '2023-12-31', hidden: true })).toEqual(['square.png'])
})

test('search looks in names, albums and tags, with every word needed', () => {
  expect(pick({ search: 'img' })).toEqual(['IMG_9.jpg', 'IMG_10.jpg'])
  expect(pick({ search: 'GRANDMA' })).toEqual(['IMG_10.jpg', 'scan.tif'])
  expect(pick({ search: 'seaside' })).toEqual(['IMG_9.jpg'])
  expect(pick({ search: ' grandma  tif ' })).toEqual(['scan.tif'])
  expect(pick({ search: 'grandma seaside' })).toEqual([])
})

test('every pair of filters gives exactly the photos that fit both', () => {
  const single: Partial<Filters>[] = [
    { use: 'used' },
    { use: 'unused' },
    { favorites: true },
    { rating: 3 },
    { small: true },
    { blurry: true },
    { lookalikes: true },
    { source: 'google' },
    { shape: 'portrait' },
    { shape: 'landscape' },
    { from: '2024-07-02' },
    { to: '2024-07-01' },
    { search: 'img' },
    { albumId: book.albums[0]!.id },
  ]
  for (const one of single) {
    for (const two of single) {
      if (Object.keys(one)[0] === Object.keys(two)[0]) continue
      const both = new Set(pick(two))
      expect(pick({ ...one, ...two })).toEqual(pick(one).filter((name) => both.has(name)))
    }
  }
})
