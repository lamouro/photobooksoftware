import { expect, test } from 'vitest'
import {
  allPages,
  applyChange,
  type Book,
  type Change,
  bookProblem,
  changePhotosQuietly,
  difference,
  edit,
  isBook,
  isChange,
  jump,
  redo,
  startHistory,
  undo,
  wholeBook,
} from '../src/index.ts'
import { randomEdit, randomFrom } from './random-edits.ts'
import { pageId, photoFrame, photoRecord, sampleBook } from './sample-book.ts'

function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(frozen)
  }
  return value
}

const rename = (title: string) => [{ type: 'changeBook' as const, values: { title } }]

test.each([1, 2, 3])('1,000 random edits undo to the start and redo to the end, set %i', (seed) => {
  const random = randomFrom(seed)
  const start = frozen(sampleBook())
  const books: Book[] = [start]
  let history = startHistory(start)
  for (let count = 0; count < 1000; count += 1) {
    history = edit(history, randomEdit(history.book, random))
    books.push(frozen(history.book))
  }
  expect(history.steps).toHaveLength(1000)
  const end = history.book
  expect(isBook(end)).toBe(true)
  expect(bookProblem(end)).toBeNull()

  for (let at = 999; at >= 0; at -= 1) {
    history = undo(history)
    if (at % 50 === 0) expect(history.book).toEqual(books[at])
  }
  expect(history.book).toEqual(start)
  for (let at = 1; at <= 1000; at += 1) history = redo(history)
  expect(history.book).toEqual(end)
  for (const at of [500, 10, 990, 0, 1000]) {
    history = jump(history, at)
    expect(history.book).toEqual(books[at])
  }
})

test('the change between two books turns one into the other', () => {
  const random = randomFrom(9)
  const start = sampleBook()
  let end = start
  for (let count = 0; count < 200; count += 1) {
    end = edit(startHistory(end), randomEdit(end, random)).book
  }
  const sent = JSON.parse(JSON.stringify(difference(start, end))) as Change
  expect(applyChange(start, sent)).toEqual(end)
  expect(applyChange(applyChange(start, sent), sent)).toEqual(end)
  expect(applyChange(end, wholeBook(start))).toEqual({
    ...start,
    styles: { ...end.styles, ...start.styles },
    stories: { ...end.stories, ...start.stories },
    photos: { ...end.photos, ...start.photos },
  })
})

test('a change to one object carries only its page, and a move carries no pages', () => {
  const book = sampleBook()
  const added = edit(startHistory(book), [
    { type: 'addObjects', pageId: pageId(book, 7), objects: [photoFrame(null)] },
  ]).book
  expect(Object.keys(difference(book, added).pages)).toEqual([pageId(book, 7)])
  const moved = edit(startHistory(book), [
    { type: 'movePages', pageIds: [pageId(book, 0), pageId(book, 1)], to: 6 },
  ]).book
  expect(difference(book, moved)).toMatchObject({ pages: {}, stories: {}, values: {} })
  expect(difference(book, moved).pageIds).toHaveLength(20)
})

test('steps are named and an edit after undo drops the steps ahead', () => {
  let history = startHistory(sampleBook())
  history = edit(history, rename('One'))
  history = edit(history, rename('Two'), { name: 'Apply theme' })
  history = edit(undo(history), rename('Three'))
  expect(history.steps.map(({ name }) => name)).toEqual(['Change title', 'Change title'])
  expect(redo(history)).toBe(history)
  expect(undo(undo(undo(history))).book.title).toBe('Summer “24”')
})

test('a drag is one step, and a burst of typing ends with a pause', () => {
  let history = startHistory(sampleBook())
  for (let now = 0; now < 50; now += 1) {
    history = edit(history, rename(`Drag ${now}`), { merge: { key: 'drag-1' }, now: now * 5000 })
  }
  expect(history.steps).toHaveLength(1)
  const typing = { key: 'title', pause: 1000 }
  for (const now of [0, 900, 1800, 2801, 2900]) {
    history = edit(history, rename(`Typed ${now}`), { merge: typing, now })
  }
  expect(history.steps).toHaveLength(3)
  history = undo(history)
  expect(history.book.title).toBe('Typed 1800')
  history = edit(history, rename('After undo'), { merge: typing, now: 1801 })
  expect(history.steps).toHaveLength(3)
  expect(undo(history).book.title).toBe('Typed 1800')
  expect(jump(history, 0).book.title).toBe('Summer “24”')
})

test('photo results that arrive quietly are not undone', () => {
  const book = sampleBook()
  const [photo, other] = Object.values(book.photos)
  const analysis = { sharpness: 1, brightness: 1, lookalike: 'a', faces: [] }
  const merge = { key: 'stars' }
  let history = startHistory(book)
  history = edit(history, [{ type: 'putPhotos', photos: [{ ...photo!, rating: 3 }] }], { merge })
  const added = photoRecord('f'.repeat(64))
  history = changePhotosQuietly(history, {
    [photo!.id]: { analysis },
    [other!.id]: { analysis },
    [added.id]: added,
  })
  history = edit(
    history,
    [{ type: 'putPhotos', photos: [{ ...history.book.photos[photo!.id]!, rating: 4 }] }],
    { merge },
  )
  expect(history.steps).toHaveLength(1)
  history = undo(history)
  expect(history.book.photos[photo!.id]).toEqual({ ...photo, analysis })
  expect(history.book.photos[other!.id]).toEqual({ ...other, analysis })
  expect(history.book.photos[added.id]).toEqual(added)
})

test('a change that touches every page is one step', () => {
  const book = sampleBook()
  const history = edit(
    startHistory(book),
    allPages(book).map((page) => ({
      type: 'changePage' as const,
      pageId: page.id,
      values: { layoutId: 'grid-4' },
    })),
    { name: 'Apply theme' },
  )
  expect(history.steps).toHaveLength(1)
  expect(undo(history).book).toEqual(book)
})

test('a value set for the first time can be saved and taken back', () => {
  const book = sampleBook()
  const page = pageId(book, 1)
  const [photo] = Object.values(book.photos)
  const history = edit(startHistory(book), [
    {
      type: 'changeBook',
      values: { header: { field: 'bookTitle', edge: 'top' }, layouts: [], endpapers: null },
    },
    { type: 'changePage', pageId: page, values: { tray: [photo!.id], numberStyleId: 'body' } },
    { type: 'putPhotos', photos: [{ ...photo!, enhance: 0.5 }] },
  ])
  expect(isChange(history.steps[0]!.reverse)).toBe(true)
  const back = undo(history)
  expect(back.book.pages).toEqual(book.pages)
  expect(back.book.header ?? null).toBeNull()
  expect(back.book.photos[photo!.id]!.enhance ?? 0).toBe(0)
  expect(redo(back).book).toEqual(history.book)
})
