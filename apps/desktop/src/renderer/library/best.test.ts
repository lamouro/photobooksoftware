import { applyCommands, createBook } from '@photobook/core'
import { expect, test } from 'vitest'
import { photoRecord, spec } from '../../../../../packages/core/tests/sample-book.ts'
import { everything, selectPhotos } from './select.ts'

const analysis = { sharpness: 0.5, brightness: 0.5, lookalike: '', faces: [] }
const book = (count: number) =>
  applyCommands(createBook(spec), [
    {
      type: 'putPhotos',
      photos: Array.from({ length: count }, (_, index) =>
        photoRecord(`p${index}`, {
          name: `${index}.jpg`,
          favorite: index === 2,
          rating: index === 4 ? 5 : 0,
          analysis: { ...analysis, lookalike: String(index) },
        }),
      ),
    },
  ])
const best = (count: number) =>
  selectPhotos(
    book(count),
    new Map(),
    { ...everything, best: true },
    {
      by: 'name',
      descending: false,
    },
  ).map(({ name }) => name)

test('Best keeps the top third, in the chosen order', () => {
  expect(best(6)).toEqual(['2.jpg', '4.jpg'])
})

test('Best rounds up, so it is never empty while there are photos', () => {
  expect(best(7)).toHaveLength(3)
  expect(best(1)).toEqual(['0.jpg'])
  expect(best(0)).toEqual([])
})
