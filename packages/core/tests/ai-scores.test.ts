import { expect, test } from 'vitest'
import {
  bookProblem,
  changePhotosQuietly,
  type Change,
  createEditor,
  difference,
  edit,
  isBook,
  isChange,
  redo,
  startHistory,
  undo,
} from '../src/index.ts'
import { photoRecord, sampleBook } from './sample-book.ts'

const aiScore = { score: 80, reason: 'Clear faces in good light' }
const photo = photoRecord('d'.repeat(64))
const importing = [{ type: 'putPhotos' as const, photos: [photo] }]

test('a book opens with and without scores, and a wrong score is refused', () => {
  const book = sampleBook()
  const [id = ''] = Object.keys(book.photos)
  const withScore = (value: unknown) => ({
    ...book,
    photos: { ...book.photos, [id]: { ...book.photos[id], aiScore: value } },
  })
  expect(isBook(book)).toBe(true)
  for (const score of [0, 100]) expect(isBook(withScore({ ...aiScore, score }))).toBe(true)
  for (const score of [-1, 101, Number.NaN, '80']) {
    expect(isBook(withScore({ ...aiScore, score }))).toBe(false)
  }
  expect(isBook(withScore({ score: 80 }))).toBe(false)
  const scored = changePhotosQuietly(startHistory(book), { [id]: { aiScore } }).book
  expect(isChange(difference(book, scored))).toBe(true)
})

test('undo keeps the scores that were paid for, and adds no photo', () => {
  const start = startHistory(sampleBook())
  const renamed = edit(start, [{ type: 'changeBook', values: { title: 'Another' } }])
  const [id = ''] = Object.keys(start.book.photos)
  const undone = undo(changePhotosQuietly(renamed, { [id]: { aiScore } }))
  expect(undone.book.title).toBe(start.book.title)
  expect(undone.book.photos[id]?.aiScore).toEqual(aiScore)

  const scored = changePhotosQuietly(edit(start, importing), { [photo.id]: { aiScore } })
  const without = undo(scored)
  expect(without.book.photos).toEqual(start.book.photos)
  const back = redo(without)
  expect(back.book.photos[photo.id]?.aiScore).toEqual(aiScore)
  expect(bookProblem(back.book)).toBeNull()
})

test('a score is saved without a step to undo', async () => {
  const book = sampleBook()
  const [id = ''] = Object.keys(book.photos)
  const saved: Change[] = []
  const editor = createEditor(book, (change) => {
    saved.push(change)
    return Promise.resolve({ saved: true, lowSpace: false })
  })
  editor.changePhotosQuietly({ [id]: { aiScore } })
  await editor.flush()
  expect(editor.state().history.steps).toEqual([])
  expect(saved).toHaveLength(1)
  expect(saved[0]?.photos).toEqual({ [id]: { aiScore } })
})

test('undo and redo keep that a photo was tried without a score', () => {
  const start = startHistory(sampleBook())
  const tried = changePhotosQuietly(edit(start, importing), { [photo.id]: { aiTried: true } })
  const back = redo(undo(tried))
  expect(back.book.photos[photo.id]?.aiTried).toBe(true)
  expect(bookProblem(back.book)).toBeNull()
  expect(isChange(difference(start.book, back.book))).toBe(true)
})
