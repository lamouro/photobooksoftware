import type { Photo } from '@photobook/core'
import { expect, test } from 'vitest'
import {
  draftBook,
  photosToSort,
  photoStacks,
  pickPhotos,
  scorePhotos,
  unscored,
  usualChoices,
} from '../src/index.ts'
import { sampleBook, samplePhoto, shapes } from './samples.ts'

const analysis = { sharpness: 0.8, brightness: 0.5, lookalike: '', faces: [] }
const looked = (score: number) => ({ aiScore: { score, reason: `Worth ${score}` } })
const photo = (index: number, change: Partial<Photo> = {}) =>
  samplePhoto(index, { width: 6000, height: 4000, analysis, ...change })
const ranked = (photos: Photo[]) => {
  const scores = scorePhotos(photos)
  return photos.toSorted((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
}
const idsOf = (photos: Photo[]) => photos.map(({ id }) => id)

test('the AI score counts for more than the measures of this PC, and less than the person', () => {
  const face = [{ x: 0.4, y: 0.3, width: 0.2, height: 0.2 }]
  const plain = photo(0, { ...looked(90), analysis: { ...analysis, sharpness: 0.6 } })
  const sharp = photo(1, { ...looked(40), analysis: { ...analysis, sharpness: 1, faces: face } })
  const liked = photo(2, { ...looked(10), favorite: true })
  const five = photo(3, { ...looked(10), rating: 5 })
  expect(idsOf(ranked([sharp, plain]))).toEqual(['photo-0', 'photo-1'])
  expect(idsOf(ranked([sharp, plain, liked])).at(0)).toBe('photo-2')
  expect(idsOf(ranked([sharp, plain, five])).at(0)).toBe('photo-3')
})

test('scores stay from 0 to 100, also when only some photos were looked at', () => {
  const some = [0, 25, 50, 75, 100].flatMap((score, index) => [
    photo(index, looked(score)),
    photo(index + 10, { rating: index }),
  ])
  for (const photos of [some, some.filter(({ rating }) => !rating)]) {
    for (const score of scorePhotos(photos).values()) {
      expect(score).toBeGreaterThanOrEqual(0)
      expect(score).toBeLessThanOrEqual(100)
    }
  }
})

const near = (index: number, change: Partial<Photo> = {}) =>
  photo(index, {
    takenAt: `2024-06-01T09:00:0${index}`,
    analysis: { ...analysis, lookalike: '0123456789abcdef', sharpness: 0.7 + index / 20 },
    ...change,
  })

test('hidden, blurry and near-duplicate photos are never sent', () => {
  const photos = [
    near(1),
    near(2),
    near(3),
    photo(4, { hidden: true }),
    photo(5, { analysis: { ...analysis, sharpness: 0.1 } }),
    photo(6),
    photo(7, looked(50)),
  ]
  expect(unscored(photos)).toEqual(['photo-3', 'photo-6'])
})

test('a second pick sends nothing, whatever the scores were', () => {
  const photos = [near(1), near(2), near(3), photo(6), photo(7)]
  const sent = unscored(photos)
  const after = photos.map((each) => (sent.includes(each.id) ? { ...each, ...looked(1) } : each))
  expect(unscored(after)).toEqual([])
  expect(photoStacks(after)).toEqual(photoStacks(photos))
  const added = photo(8)
  expect(unscored([...after, added])).toEqual([added.id])
})

test('picking keeps the best and says why each photo is in or out', () => {
  const photos = [
    photo(0, looked(95)),
    photo(1, { favorite: true, ...looked(30) }),
    photo(2, { rating: 3 }),
    photo(3, { analysis: { ...analysis, faces: [{ x: 0, y: 0, width: 0.1, height: 0.1 }] } }),
    photo(4, { analysis: { ...analysis, brightness: 0.05 } }),
    photo(5, { analysis: { ...analysis, sharpness: 0.05 } }),
    photo(6, { hidden: true }),
  ]
  const { picked, left } = pickPhotos(photos, 3)
  expect(picked.map((each) => [each.photo.id, each.reason])).toEqual([
    ['photo-1', 'favorite'],
    ['photo-2', 'stars'],
    ['photo-0', 'looked'],
  ])
  expect(left.map((each) => [each.photo.id, each.reason])).toEqual([
    ['photo-3', 'lower'],
    ['photo-4', 'dim'],
    ['photo-5', 'blurry'],
  ])
  expect(pickPhotos(photos, 0).picked).toEqual([])
  expect(pickPhotos(photos, 99).left).toHaveLength(1)
  expect(pickPhotos([], 5)).toEqual({ picked: [], left: [] })
})

test('the scores decide which photos a sorted book holds', () => {
  const photos = Array.from({ length: 80 }, (_, index) =>
    photo(index, {
      analysis: { ...analysis, sharpness: 0.75 + (index % 5) / 20 },
      ...looked((index * 37) % 101),
    }),
  )
  const book = sampleBook(shapes.portrait, photos)
  const choices = { ...usualChoices, into: 'replace' as const }
  const picked = pickPhotos(photosToSort(book, choices), 30).picked.map((each) => each.photo.id)
  const best = photos
    .toSorted((a, b) => (b.aiScore?.score ?? 0) - (a.aiScore?.score ?? 0))
    .slice(0, 20)
  for (const { id } of best) expect(picked).toContain(id)
  expect(draftBook(book, { ...choices, picked }).placed.toSorted()).toEqual(picked.toSorted())
})

test('a photo that was tried without a score is not sent again', () => {
  const photos = [photo(1), photo(2, { aiTried: true }), photo(3, looked(40))]
  expect(unscored(photos)).toEqual(['photo-1'])
})
