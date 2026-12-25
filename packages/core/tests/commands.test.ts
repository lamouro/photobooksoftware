import { expect, test } from 'vitest'
import {
  applyChange,
  applyCommands,
  type Book,
  bookProblem,
  type Command,
  createBook,
  difference,
  fromPoints,
  isBook,
  isChange,
  newId,
  pageLimits,
  type PageObject,
  toPoints,
  wholeBook,
} from '../src/index.ts'
import {
  black,
  pageId,
  photoFrame,
  sampleBook,
  spec,
  storyOf,
  textBox,
  twoPages,
} from './sample-book.ts'

const ids = (items: { id: string }[]) => items.map(({ id }) => id)

test('a new book is legal, blank and titled', () => {
  const book = createBook(spec)
  expect(book).toMatchObject({ title: 'Untitled book', spec })
  expect(book.pages).toHaveLength(20)
  expect(isBook(JSON.parse(JSON.stringify(book)))).toBe(true)
  expect(bookProblem(book)).toBeNull()
  expect(new Set(ids([book, book.cover, ...book.pages])).size).toBe(22)
})

test('pages move, swap and keep their order numbers', () => {
  const book = sampleBook()
  const before = ids(book.pages)
  const pair = before.slice(0, 2) as [string, string]
  const moved = applyCommands(book, [{ type: 'movePages', pageIds: pair, to: 2 }])
  expect(ids(moved.pages)).toEqual([...before.slice(2, 4), ...pair, ...before.slice(4)])
  expect(moved.pages.map(({ order }) => order)).toEqual(moved.pages.map((_, index) => index))
  const swapped = applyCommands(book, [{ type: 'swapPages', pageIds: pair }])
  expect(ids(swapped.pages)).toEqual([before[1], before[0], ...before.slice(2)])
})

test('objects reorder, group and change', () => {
  const book = sampleBook()
  const [first, second, third] = book.cover.objects
  const pageOf = { pageId: book.cover.id }
  const next = applyCommands(book, [
    { type: 'reorderObjects', ...pageOf, objectIds: [first!.id], to: 1 },
    { type: 'groupObjects', ...pageOf, objectIds: [first!.id, third!.id], groupId: 'g1' },
    { type: 'changeObjects', ...pageOf, objects: { [second!.id]: { thickness: 3 } } },
  ])
  expect(ids(next.cover.objects)).toEqual(ids([second!, first!, third!]))
  expect(next.cover.objects.map(({ groupId }) => groupId)).toEqual([null, 'g1', 'g1'])
  expect(next.cover.objects[0]).toMatchObject({ thickness: 3 })
})

test('deleting pages mends chapters, notes and stories', () => {
  const book = applyCommands(sampleBook(), [{ type: 'addPages', at: 20, pages: twoPages() }])
  const deleted = (from: number) => [pageId(book, from), pageId(book, from + 1)]
  const next = applyCommands(book, [{ type: 'deletePages', pageIds: deleted(2) }])
  expect(next.chapters).toEqual([{ ...book.chapters[0], startPageId: pageId(book, 4) }])
  expect(next.notes).toEqual([])
  const story = book.pages[0]!.objects.find((object) => object.kind === 'text')!.storyId
  const first = applyCommands(book, [{ type: 'deletePages', pageIds: deleted(0) }])
  expect(first.stories).not.toHaveProperty(story)
  expect(first.chapters).toEqual(book.chapters)
  const taken = applyCommands(book, [
    {
      type: 'changeBook',
      values: {
        chapters: [...book.chapters, { id: 'two', name: 'Two', startPageId: pageId(book, 4) }],
      },
    },
    { type: 'deletePages', pageIds: deleted(2) },
  ])
  expect(ids(taken.chapters)).toEqual(['two'])
})

test('a story shown twice, or moved in one step, survives a deleted box', () => {
  const start = sampleBook()
  const story = storyOf('Shared')
  const boxes: [PageObject, PageObject] = [textBox(story.id), textBox(story.id)]
  const book = applyCommands(start, [
    { type: 'putStories', stories: [story] },
    { type: 'addObjects', pageId: pageId(start, 8), objects: boxes },
  ])
  const drop = (id: string): Command => ({
    type: 'deleteObjects',
    pageId: pageId(book, 8),
    objectIds: [id],
  })
  const once = applyCommands(book, [drop(boxes[0].id)])
  expect(once.stories).toHaveProperty(story.id)
  const moved = applyCommands(once, [
    drop(boxes[1].id),
    { type: 'addObjects', pageId: pageId(book, 9), objects: [boxes[1]] },
  ])
  expect(moved.stories).toHaveProperty(story.id)
  expect(applyCommands(once, [drop(boxes[1].id)]).stories).not.toHaveProperty(story.id)
})

test('deleting a caption unlinks it, and deleting a photo empties its frames', () => {
  const book = sampleBook()
  const [frame, caption] = book.pages[0]!.objects
  const photoIds = Object.keys(book.photos).slice(0, 2)
  const unlinked = applyCommands(book, [
    { type: 'deleteObjects', pageId: pageId(book, 0), objectIds: [caption!.id] },
  ])
  expect(unlinked.pages[0]!.objects).toEqual([{ ...frame, captionId: null }])
  const emptied = applyCommands(book, [{ type: 'deletePhotos', photoIds }])
  expect(emptied.pages[0]!.objects[0]).toMatchObject({ photoId: null })
  expect(emptied.pages[4]!.background).toBeNull()
  expect(emptied.albums[0]!.photoIds).toHaveLength(3)
})

test('deleting a style moves its text to another', () => {
  const book = sampleBook()
  const next = applyCommands(book, [
    { type: 'deleteStyle', styleId: 'body', replaceWith: 'quote' },
    { type: 'deleteStyle', styleId: 'page-number', replaceWith: 'caption' },
  ])
  const used = Object.values(next.stories).flatMap((story) =>
    story.paragraphs.map(({ styleId }) => styleId),
  )
  expect(new Set(used)).toEqual(new Set(['quote']))
  expect(next.pageNumbers.styleId).toBe('caption')
})

const adding = (count: number): Command => ({
  type: 'addPages',
  at: 20,
  pages: Array.from({ length: count / 2 }, twoPages).flat(),
})

test.each([
  [{ size: '5x5', cover: 'softcover', paper: 'standard' }, 80],
  [{ size: '5x5', cover: 'softcover', paper: 'premium' }, 80],
  [{ size: '7x7', cover: 'softcover', paper: 'standard' }, 440],
  [{ size: '8x10', cover: 'hardcover', paper: 'premium' }, 240],
  [{ size: '12x12', cover: 'layflat', paper: 'layflat' }, 110],
] as const)('%o holds %i pages', (choice, most) => {
  const book = createBook({ ...spec, ...choice })
  expect(pageLimits(choice).most).toBe(most)
  expect(applyCommands(book, [adding(most - 20)]).pages).toHaveLength(most)
  expect(() => applyCommands(book, [adding(most - 18)])).toThrow(`holds up to ${most} pages`)
})

test('page counts stay even and above the least', () => {
  const book = sampleBook()
  expect(() =>
    applyCommands(book, [{ type: 'addPages', at: 0, pages: twoPages().slice(1) }]),
  ).toThrow('in pairs')
  expect(() =>
    applyCommands(book, [{ type: 'deletePages', pageIds: [pageId(book, 0), pageId(book, 1)] }]),
  ).toThrow('at least 20 pages')
  expect(
    applyCommands(book, [
      { type: 'deletePages', pageIds: ids(book.pages) },
      { type: 'addPages', at: 0, pages: Array.from({ length: 10 }, twoPages).flat() },
    ]).pages,
  ).toHaveLength(20)
})

const wrongEdits: [string, (book: Book) => Command][] = [
  ['a text box without a story', (book) => add(book, textBox('nowhere'))],
  ['a frame with an unknown photo', (book) => add(book, photoFrame('constructor'))],
  ['a repeated object', (book) => add(book, book.pages[0]!.objects[0]!)],
  ['a value that is not a number', (book) => add(book, photoFrame(null, { x: Number.NaN }))],
  ['a crop out of range', (book) => add(book, frameWithZoom(4.1))],
  ['a page that is not there', (book) => ({ ...add(book, photoFrame(null)), pageId: 'gone' })],
  [
    'a setting of another kind',
    (book) => ({
      type: 'changeObjects',
      pageId: pageId(book, 0),
      objects: { [book.pages[0]!.objects[0]!.id]: { thickness: 2 } },
    }),
  ],
]
const add = (book: Book, object: PageObject) => ({
  type: 'addObjects' as const,
  pageId: pageId(book, 5),
  objects: [object],
})
const frameWithZoom = (zoom: number) => {
  const frame = photoFrame(null)
  return { ...frame, crop: { ...frame.crop, zoom } }
}

test.each(wrongEdits)('refuses %s', (_name, command) => {
  const book = sampleBook()
  expect(() => applyCommands(book, [command(book)])).toThrow(Error)
})

test('the ranges reach their ends', () => {
  const book = sampleBook()
  expect(() => applyCommands(book, [add(book, frameWithZoom(4))])).not.toThrow()
  expect(() => applyCommands(book, [add(book, frameWithZoom(1))])).not.toThrow()
})

test('changes from outside are checked', () => {
  const book = sampleBook()
  const change = difference(book, { ...book, title: 'New' })
  expect(isChange(change)).toBe(true)
  const wrong: unknown[] = [
    null,
    [],
    {},
    { ...change, extra: 1 },
    { ...change, values: { title: 'x'.repeat(1001) } },
    { ...change, values: { id: 'other' } },
    { ...change, pageIds: [1] },
    { ...change, stories: { a: { id: 'a', paragraphs: 'text' } } },
    { ...change, styles: JSON.parse('{"__proto__": null}') as unknown },
    { ...change, values: { cover: { ...book.cover, objects: [{ kind: 'photo' }] } } },
    { ...change, values: { theme: { ...book.theme, colors: [{ ...black, k: 101 }] } } },
  ]
  expect(wrong.map((value) => isChange(value))).toEqual(wrong.map(() => false))
  expect(() => applyChange(book, { ...change, photos: { new: { rating: 1 } } })).toThrow(
    'incomplete',
  )
  expect(() => applyChange(book, { ...change, pageIds: [newId()] })).toThrow('no page')
})

test('units convert both ways', () => {
  expect(toPoints(1, 'in')).toBe(72)
  expect(toPoints(25.4, 'mm')).toBeCloseTo(72, 9)
  expect(toPoints(2.54, 'cm')).toBeCloseTo(72, 9)
  expect(fromPoints(36, 'in')).toBe(0.5)
  expect(fromPoints(36, 'pt')).toBe(36)
})

test('every optional value is accepted and a broken one is not', () => {
  const book = sampleBook()
  const [first, ...others] = book.pages
  const [photo] = Object.values(book.photos)
  const full: Book = {
    ...book,
    guides: {
      all: [{ axis: 'x', at: 20 }],
      locked: true,
      grid: { shown: true, columns: 4, rows: 3, gap: 9, margin: 18 },
    },
    theme: book.theme && { ...book.theme, margin: 36, styles: Object.values(book.styles) },
    stories: {
      ...book.stories,
      extra: {
        id: 'extra',
        paragraphs: [{ styleId: 'body', runs: [{ field: 'bookSubtitle' }] }],
      },
    },
    photos: {
      ...book.photos,
      [photo!.id]: {
        ...photo!,
        addedAt: '2024-07-02T09:00:00',
        camera: 'Sample 1',
        tags: ['sea'],
        fromRawPreview: true,
        sourceFile: { bytes: 1200, modified: 1.7e12 },
      },
    },
    pages: [
      { ...first!, guides: [{ axis: 'y', at: -4 }], spacing: { gap: 6, margin: 24 } },
      ...others,
    ],
  }
  expect(isBook(full)).toBe(true)
  expect(isChange(wholeBook(full))).toBe(true)
  const pages = [{ ...first, spacing: { gap: 'wide', margin: 24 } }, ...others]
  expect(isBook({ ...full, pages })).toBe(false)
})
