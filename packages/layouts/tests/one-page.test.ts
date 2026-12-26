import {
  applyCommands,
  type Book,
  edit,
  type Id,
  isBook,
  type Page,
  type PhotoFrame,
  startHistory,
  undo,
} from '@photobook/core'
import { expect, test } from 'vitest'
import {
  applyLayout,
  changePhotoCount,
  draftBook,
  fillEmpty,
  findLayout,
  layouts,
  photoCount,
  photoSlots,
  scorePhotos,
  trayOf,
  tryAnother,
  usualChoices,
} from '../src/index.ts'
import { arrange } from '../src/layout.ts'
import { cropLoss } from '../src/apply.ts'
import { isWordless } from '../src/fill.ts'
import { photoFrame, textBox } from '../../core/tests/sample-book.ts'
import { pageId, sampleBook, samplePhoto, shapes } from './samples.ts'

const start = Date.UTC(2024, 5, 1, 9)
const taken = (hour: number) => ({
  takenAt: new Date(start + hour * 3_600_000).toISOString().slice(0, 19),
  dateFrom: 'photo' as const,
})

const photos = Array.from({ length: 60 }, (_, index) =>
  samplePhoto(index, { ...taken(index), rating: (index * 7) % 6 }),
)

const heldOn = ({ objects }: Page): Id[] =>
  objects.flatMap((object) => (object.kind === 'photo' ? (object.photoId ?? []) : []))
const pageOf = (book: Book, index: number): Page => {
  const page = book.pages[index]
  if (!page) throw new Error('No such page')
  return page
}

function sorted(perPage: number[], some = photos.slice(0, 50)): Book {
  const book = sampleBook(shapes.portrait, photos)
  const { commands } = draftBook(book, {
    ...usualChoices,
    into: 'replace',
    chapters: 'none',
    perPage,
    photoIds: some.map(({ id }) => id),
  })
  return applyCommands(book, commands)
}

const change = (book: Book, at: number, count: number) => {
  const next = applyCommands(book, changePhotoCount(book, pageId(book, at), count, layouts))
  expect(isBook(next)).toBe(true)
  return next
}

test('fewer photos: the lowest scores go to the tray, and more brings them back first', () => {
  const book = sorted([4])
  const before = heldOn(pageOf(book, 3))
  const scores = scorePhotos(before.flatMap((id) => book.photos[id] ?? []))
  const best = before.toSorted((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0))
  const fewer = change(book, 3, 2)
  expect(heldOn(pageOf(fewer, 3)).toSorted()).toEqual(best.slice(0, 2).toSorted())
  expect(trayOf(fewer, [pageId(book, 3)]).toSorted()).toEqual(best.slice(2).toSorted())
  const more = change(fewer, 3, 4)
  expect(heldOn(pageOf(more, 3)).toSorted()).toEqual(before.toSorted())
  expect(trayOf(more, [pageId(book, 3)])).toEqual([])
})

test('more photos: the unused ones nearest in time, never one from another page', () => {
  const book = sorted([2])
  const before = heldOn(pageOf(book, 24))
  const more = change(book, 24, 5)
  const added = heldOn(pageOf(more, 24)).filter((id) => !before.includes(id))
  expect(added.toSorted()).toEqual(['photo-50', 'photo-51', 'photo-52'])
  const everything = more.pages.flatMap(heldOn)
  expect(new Set(everything).size).toBe(everything.length)
})

test('more photos take the unused ones that wait beside other pages, and none stay there', () => {
  const book = sorted([4], photos)
  const fewer = change(change(book, 3, 1), 12, 2)
  expect(
    trayOf(
      fewer,
      fewer.pages.map(({ id }) => id),
    ),
  ).toHaveLength(5)
  const more = change(fewer, 7, 6)
  expect(heldOn(pageOf(more, 7))).toHaveLength(6)
  const all = more.pages.flatMap((page) => [...heldOn(page), ...(page.tray ?? [])])
  expect(all.toSorted()).toEqual(photos.map(({ id }) => id).toSorted())
})

test('filling empty frames takes the photos out of every tray', () => {
  const book = change(change(sorted([4], photos), 7, 6), 3, 2)
  const filled = applyCommands(book, fillEmpty(book, pageId(book, 7)))
  expect(heldOn(pageOf(filled, 7))).toHaveLength(6)
  expect(filled.pages.flatMap(({ tray }) => tray ?? [])).toEqual([])
})

test('hidden photos stay out, and blurry ones come last', () => {
  const analysis = { sharpness: 0.05, brightness: 0.5, lookalike: '0123456789abcdef', faces: [] }
  const late = photos.map((photo, index) =>
    index === 50 ? { ...photo, hidden: true } : index === 51 ? { ...photo, analysis } : photo,
  )
  const book = sorted([2], late.slice(0, 50))
  const some = { ...book, photos: Object.fromEntries(late.map((photo) => [photo.id, photo])) }
  const added = heldOn(pageOf(change(some, 24, 4), 24))
  expect(added).toEqual(expect.arrayContaining(['photo-52', 'photo-53']))
})

test('with nothing left to add, the page gets empty frames to fill', () => {
  const book = sorted([4], photos)
  const next = change(book, 3, 6)
  expect(heldOn(pageOf(next, 3)).toSorted()).toEqual(heldOn(pageOf(book, 3)).toSorted())
  expect(photoCount(next, pageOf(next, 3))).toBe(6)
  expect(photoCount(change(next, 3, 4), pageOf(change(next, 3, 4), 3))).toBe(4)
})

test('every page takes every count in one step, and one undo takes it back', () => {
  for (const spec of Object.values(shapes)) {
    const book = { ...sorted([1, 2, 4, 6]), spec }
    for (const at of [0, 1, 2, 5, 12]) {
      for (const count of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16]) {
        const history = edit(
          startHistory(book),
          changePhotoCount(book, pageId(book, at), count, layouts),
          { name: 'Change photos' },
        )
        expect(photoCount(history.book, pageOf(history.book, at)), `${at}: ${count}`).toBe(count)
        expect(undo(history).book).toEqual(book)
      }
    }
  }
})

const wordsOn = (book: Book, page: Page) =>
  page.objects
    .flatMap((object) => (object.kind === 'text' ? [object.storyId] : []))
    .flatMap((id) => book.stories[id]?.paragraphs ?? [])
    .flatMap(({ runs }) => runs.map((run) => ('text' in run ? run.text : `[${run.field}]`)))
    .filter((word) => word.trim() && word !== '[photoCaption]')
    .toSorted()

test('words on the page are never lost, at any count or arrangement', () => {
  const plain = sorted([2])
  const id = pageId(plain, 3)
  const story = findLayout(layouts, 'one-story')
  if (!story) throw new Error('No layout')
  let book = applyCommands(plain, applyLayout(plain, id, story).commands)
  const boxes = pageOf(book, 3).objects.flatMap((object) =>
    object.kind === 'text' ? [object.storyId] : [],
  )
  book = applyCommands(book, [
    {
      type: 'putStories',
      stories: boxes.map((storyId, index) => ({
        id: storyId,
        paragraphs: [{ styleId: index ? 'body' : 'heading', runs: [{ text: `Words ${index}` }] }],
      })),
    },
  ])
  const before = wordsOn(book, pageOf(book, 3))
  expect(before).toHaveLength(2)
  for (const count of [1, 2, 3, 4, 5, 6, 9, 12, 1]) {
    book = change(book, 3, count)
    expect(wordsOn(book, pageOf(book, 3)), `${count}`).toEqual(before)
    book = applyCommands(book, tryAnother(book, id, layouts))
    expect(wordsOn(book, pageOf(book, 3)), `${count}`).toEqual(before)
  }
})

test('another arrangement goes on for a page with words, those made for words first', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const plain = sorted([count])
    const id = pageId(plain, 3)
    const box = textBox('typed-story')
    let book = applyCommands(plain, [
      {
        type: 'putStories',
        stories: [
          {
            id: 'typed-story',
            paragraphs: [{ styleId: 'body', runs: [{ text: 'Our first day' }] }],
          },
        ],
      },
      { type: 'addObjects', pageId: id, objects: [box] },
    ])
    const own = layouts.filter(
      (layout) => layout.kind === 'page' && photoSlots(layout).length === count,
    )
    const made = own.filter((layout) => !isWordless(layout)).map((layout) => layout.id)
    const seen: (string | null)[] = []
    for (const _ of own) {
      book = applyCommands(book, tryAnother(book, id, layouts))
      expect(wordsOn(book, pageOf(book, 3))).toEqual(['Our first day'])
      expect(heldOn(pageOf(book, 3)).toSorted()).toEqual(heldOn(pageOf(plain, 3)).toSorted())
      seen.push(pageOf(book, 3).layoutId)
    }
    expect(new Set(seen)).toEqual(new Set(own.map((layout) => layout.id)))
    expect(new Set(seen.slice(0, made.length))).toEqual(new Set(made))
  }
})

test('a chapter page keeps its name when photos are added', () => {
  const chaptered = photos.map((photo, index) => ({
    ...photo,
    ...taken(index + (index < 30 ? 0 : 400)),
  }))
  const empty = sampleBook(shapes.landscape, chaptered)
  const { commands } = draftBook(empty, { ...usualChoices, into: 'replace' })
  const book = applyCommands(empty, commands)
  const at = book.pages.findIndex(({ layoutId }) => layoutId === 'chapter-opener')
  expect(wordsOn(change(book, at, 3), pageOf(change(book, at, 3), at))).toContain('[chapterName]')
})

test('a locked page and the cover do not change', () => {
  const book = sorted([2])
  const id = pageId(book, 3)
  const locked = applyCommands(book, [{ type: 'changePage', pageId: id, values: { locked: true } }])
  expect(changePhotoCount(locked, id, 4, layouts)).toEqual([])
  expect(tryAnother(locked, id, layouts)).toEqual([])
  expect(changePhotoCount(book, book.cover.id, 4, layouts)).toEqual([])
})

test('another arrangement steps through every layout for the same photos and comes round', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const book = sorted([count])
    const id = pageId(book, 3)
    const before = heldOn(pageOf(book, 3)).toSorted()
    const own = layouts.filter(
      (layout) =>
        layout.kind === 'page' && isWordless(layout) && photoSlots(layout).length === count,
    )
    const seen: (string | null)[] = []
    let next = book
    for (const _ of own) {
      next = applyCommands(next, tryAnother(next, id, layouts))
      expect(heldOn(pageOf(next, 3)).toSorted()).toEqual(before)
      seen.push(pageOf(next, 3).layoutId)
    }
    expect(new Set(seen).size).toBe(own.length)
    expect(seen.at(-1)).toBe(pageOf(book, 3).layoutId)
  }
})

test('every count has at least six layouts that suit some photo shape at each book shape', () => {
  for (const [name, spec] of Object.entries(shapes)) {
    const book = sampleBook(spec)
    for (const count of [1, 2, 3, 4, 5, 6]) {
      const good = layouts.filter((layout) => {
        if (layout.kind !== 'page' || !isWordless(layout)) return false
        if (photoSlots(layout).length !== count) return false
        const boxes = arrange(book, pageId(book, 1), layout)
          .filter(({ slot }) => slot.kind === 'photo')
          .map(({ whole }) => whole)
        const area = boxes.reduce((sum, { width, height }) => sum + width * height, 0)
        const loss = [
          { width: 3, height: 2 },
          { width: 4, height: 3 },
          { width: 2, height: 3 },
        ].map((photo) => boxes.reduce((sum, box) => sum + cropLoss(photo, box), 0) / count)
        return Math.min(...loss) < 0.3 && area > 0.3 * spec.trim.width * spec.trim.height
      })
      expect(good.length, `${count} on ${name}`).toBeGreaterThanOrEqual(6)
    }
  }
})

const pageWith = (...frames: Partial<PhotoFrame>[]): Book => {
  const book = sampleBook()
  const objects = frames.map((frame, index) => ({
    ...photoFrame('photo-0'),
    x: 30 + index * 40,
    y: 30 + index * 40,
    ...frame,
  }))
  return applyCommands(book, [{ type: 'addObjects', pageId: pageId(book, 3), objects }])
}
const countsAfter = (book: Book, wanted: number[]) =>
  wanted.map((count) => {
    const next = change(book, 3, count)
    return photoCount(next, pageOf(next, 3))
  })

test('a page that holds the same photo twice takes every count', () => {
  const book = pageWith({}, {}, { photoId: 'photo-1' })
  expect(countsAfter(book, [1, 2, 3, 4])).toEqual([1, 2, 3, 4])
  const one = change(book, 3, 1)
  const shown = heldOn(pageOf(one, 3))
  const tray = trayOf(one, [pageId(book, 3)])
  expect([...shown, ...tray].toSorted()).toEqual(['photo-0', 'photo-1'])
})

test('locked photos and locked empty frames stay and count', () => {
  const locked = pageWith({ locked: true }, { photoId: 'photo-1' }, { photoId: 'photo-2' })
  expect(countsAfter(locked, [1, 2, 3, 4])).toEqual([1, 2, 3, 4])
  const one = change(locked, 3, 1)
  expect(pageOf(one, 3).objects).toEqual(pageOf(locked, 3).objects.slice(0, 1))
  expect(trayOf(one, [pageId(locked, 3)])).toEqual(['photo-1', 'photo-2'])
  const empty = pageWith({}, { photoId: null }, { photoId: null, locked: true })
  expect(countsAfter(empty, [1, 2, 3, 4])).toEqual([1, 2, 3, 4])
})
