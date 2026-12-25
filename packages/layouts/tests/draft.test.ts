import {
  applyCommands,
  type Book,
  type BookSpec,
  type Id,
  isBook,
  pageCountProblem,
  type Photo,
  startHistory,
  edit,
  undo,
} from '@photobook/core'
import { expect, test } from 'vitest'
import {
  autoflow,
  type Draft,
  draftBook,
  type DraftChoices,
  findLayout,
  type Layout,
  layouts,
  planDraft,
  redoSpread,
  themes,
  usualChoices,
} from '../src/index.ts'
import { pageId, sampleBook, samplePhoto, shapes } from './samples.ts'

const start = Date.UTC(2024, 5, 1, 9)
const minutes = 60_000

function trip(count: number, kind: number): Photo[] {
  let time = start
  return Array.from({ length: count }, (_, index) => {
    const step = (index * 7919 + kind * 31) % 97
    const longGap = kind % 4 ? step % (23 + kind) === 0 : false
    time += (longGap ? 5 * 24 * 60 : step % 11 === 0 ? 90 : 3) * minutes
    const isUndated = kind % 5 === 2 && step % 9 === 0
    const isBlurred = kind % 3 === 1 && step % 13 === 0
    return samplePhoto(index, {
      takenAt: isUndated ? null : new Date(time).toISOString().slice(0, 19),
      dateFrom: isUndated ? null : 'photo',
      rating: kind % 2 ? step % 6 : 0,
      hidden: step === 5,
      caption: index % 3 ? '' : 'By the water',
      analysis:
        kind % 3 === 0
          ? null
          : {
              sharpness: isBlurred ? 0.1 : 0.8,
              brightness: 0.3 + (step % 40) / 100,
              lookalike: (((index >> 1) * 2654435761) % 2 ** 32)
                .toString(16)
                .padStart(8, '0')
                .repeat(2),
              faces: step % 4 ? [] : [{ x: 0.4, y: 0.3, width: 0.15, height: 0.2 }],
            },
    })
  })
}

const counts = [5, 6, 7, 9, 12, 18, 23, 31, 40, 55, 73, 97, 120, 160, 200, 260, 350, 500, 750, 1000]
const specs: BookSpec[] = [
  shapes.square,
  shapes.portrait,
  shapes.landscape,
  { ...shapes.landscape, paper: 'premium' },
  { ...shapes.square, size: '5x5', trim: { width: 360, height: 360 } },
]

function placedOn(book: Book): Id[] {
  return book.pages.flatMap((page, index) =>
    page.objects.flatMap((object) => {
      if (object.kind !== 'photo' || !object.photoId) return []
      const left = index % 2 === 0 ? book.pages[index - 1] : undefined
      const isSecondHalf = left?.objects.some(
        (item) => item.kind === 'photo' && item.groupId !== null && item.groupId === object.groupId,
      )
      return isSecondHalf ? [] : [object.photoId]
    }),
  )
}

function expectAccounted(book: Book, next: Book, draft: Draft): void {
  const placed = placedOn(next)
  expect(new Set(placed).size).toBe(placed.length)
  expect(placed.toSorted()).toEqual(draft.placed.toSorted())
  const all = [...placed, ...draft.leftOut.map(({ photoId }) => photoId)]
  expect(all.toSorted()).toEqual(Object.keys(book.photos).toSorted())
}

for (const [index, count] of counts.entries()) {
  test(`${count} photos: legal, complete and repeatable`, () => {
    const spec = specs[index % specs.length] ?? shapes.square
    const book = sampleBook(spec, trip(count, index))
    const choices: DraftChoices = {
      ...usualChoices,
      into: 'replace',
      theme: themes[index % themes.length] ?? null,
      perPage: [[2], usualChoices.perPage, [5, 6]][index % 3] ?? [],
      captions: (['none', 'date', 'caption'] as const)[index % 3] ?? 'none',
      seed: index + 1,
    }
    const draft = draftBook(book, choices)
    const next = applyCommands(book, draft.commands)
    expect(pageCountProblem(next)).toBeNull()
    expect(isBook(next)).toBe(true)
    expect(next.pages).toHaveLength(draft.pages)
    expectAccounted(book, next, draft)
    expect(draftBook(book, choices).commands).toEqual(draft.commands)
    const { photos, chapters, pages } = planDraft(book, choices)
    expect({ photos, pages }).toEqual({ photos: draft.photos, pages: draft.pages })
    expect(chapters).toBe(draft.chapters)
    const isEmpty = next.pages.map(({ objects }) => objects.length === 0)
    const lastUsed = isEmpty.lastIndexOf(false)
    expect(isEmpty.length - 1 - lastUsed).toBe(draft.blankPages)
    for (const { startPageId } of next.chapters) {
      const at = next.pages.findIndex(({ id }) => id === startPageId)
      expect(at % 2).toBe(1)
    }
  })
}

test('200 photos draft in well under 10 seconds', { timeout: minutes }, () => {
  const book = sampleBook(shapes.landscape, trip(200, 1))
  const tries = [1, 2, 3].map(() => {
    const from = performance.now()
    const draft = draftBook(book, { ...usualChoices, into: 'replace' })
    applyCommands(book, draft.commands)
    return performance.now() - from
  })
  expect(Math.min(...tries)).toBeLessThan(10_000)
})

test('a draft is one undo step', () => {
  const book = sampleBook(shapes.portrait, trip(60, 1))
  const draft = draftBook(book, { ...usualChoices, into: 'replace', theme: themes[3] ?? null })
  const history = edit(startHistory(book), draft.commands, { name: 'Draft my book' })
  expect(undo(history).book).toEqual(book)
})

test('another seed gives another book, and the first can be made again', () => {
  const book = sampleBook(shapes.portrait, trip(120, 1))
  const make = (seed: number) => {
    const draft = draftBook(book, { ...usualChoices, into: 'replace', seed })
    return applyCommands(book, draft.commands).pages.map(({ layoutId }) => layoutId)
  }
  expect(make(2)).not.toEqual(make(1))
  expect(make(1)).toEqual(make(1))
})

test('a locked page is never touched and keeps its place', () => {
  let book = sampleBook(shapes.portrait, trip(90, 1))
  const layout = findLayout(layouts, 'two-columns') as Layout
  const filled = autoflow(book, layout, {
    photoIds: ['photo-0', 'photo-1'],
    order: 'library',
    into: 'replace',
  })
  book = applyCommands(book, filled.commands)
  const at = book.pages.findIndex(({ objects }) => objects.length === 2)
  const locks = [at, 7].map((index) => ({
    type: 'changePage' as const,
    pageId: pageId(book, index),
    values: { locked: true },
  }))
  book = applyCommands(book, locks)
  const draft = draftBook(book, { ...usualChoices, into: 'replace' })
  const next = applyCommands(book, draft.commands)
  expect(next.pages[at]).toEqual(book.pages[at])
  expect(next.pages[7]).toEqual(book.pages[7])
  expect(draft.leftOut).toContainEqual({ photoId: 'photo-0', reason: 'alreadyUsed' })
  const placed = placedOn(next)
  expect(new Set(placed).size).toBe(placed.length)
  expect(pageCountProblem(next)).toBeNull()
})

test('adding to the end leaves every earlier page as it was', () => {
  const book = sampleBook(shapes.portrait, trip(60, 1))
  const first = draftBook(book, {
    ...usualChoices,
    into: 'replace',
    photoIds: Object.keys(book.photos).slice(0, 30),
  })
  const half = applyCommands(book, first.commands)
  const draft = draftBook(half, { ...usualChoices })
  const next = applyCommands(half, draft.commands)
  expect(next.pages.slice(0, half.pages.length)).toEqual(half.pages)
  expect(next.cover.objects.map(({ id }) => id)).toEqual(half.cover.objects.map(({ id }) => id))
  expect(next.pages.length).toBeGreaterThan(half.pages.length)
  expectAccounted(half, next, {
    ...draft,
    placed: placedOn(next),
    leftOut: draft.leftOut.filter(({ reason }) => reason !== 'alreadyUsed'),
  })
})

test('too many photos fill the largest pages first, then the lowest scores are left out', () => {
  const spec = { ...shapes.square, size: '5x5' as const, trim: { width: 360, height: 360 } }
  const photos = Array.from({ length: 600 }, (_, index) =>
    samplePhoto(index, { rating: (index % 5) + 1 }),
  )
  const book = sampleBook(spec, photos)
  const draft = draftBook(book, { ...usualChoices, into: 'replace' })
  expect([draft.pages, draft.photos, draft.leftOut.length]).toEqual([80, 427, 173])
  expect(new Set(draft.leftOut.map(({ photoId }) => book.photos[photoId]?.rating))).toEqual(
    new Set([1, 2]),
  )
  expect(draft.leftOut.every(({ reason }) => reason === 'noRoom')).toBe(true)
})

test('full-page photos open chapters, stay apart and print at 200 DPI', () => {
  const book = sampleBook(shapes.landscape, trip(300, 1))
  const { commands } = draftBook(book, { ...usualChoices, into: 'replace' })
  const next = applyCommands(book, commands)
  const starts = new Set(next.chapters.map(({ startPageId }) => startPageId))
  const spreads = next.pages
    .slice(1, -1)
    .flatMap((page, index, pages) => (index % 2 ? [] : [[page, pages[index + 1] ?? page]]))
  const features = spreads.map((pages) =>
    pages.some(({ layoutId }) =>
      ['one-full', 'spread-full', 'spread-hero-grid'].includes(layoutId ?? ''),
    ),
  )
  const opens = spreads.map(([page]) => starts.has(page?.id ?? ''))
  features.forEach((isFeature, index) => {
    if (isFeature && !opens[index] && !opens[index + 1]) expect(features[index + 1]).toBe(false)
  })
  const others = features.filter((isFeature, index) => isFeature && !opens[index]).length
  expect(others).toBeGreaterThan(spreads.length / 20)
  expect(others).toBeLessThan(spreads.length / 4)
  const small = trip(60, 1).map((photo) => ({
    ...photo,
    width: photo.width / 5,
    height: photo.height / 5,
  }))
  const low = sampleBook(shapes.landscape, small)
  const lowBook = applyCommands(low, draftBook(low, { ...usualChoices, into: 'replace' }).commands)
  expect(lowBook.pages.some(({ layoutId }) => layoutId === 'one-full')).toBe(false)
})

test('chapters follow breaks of three days, and albums when asked', () => {
  const day = 24 * 60 * minutes
  const at = (index: number, days: number) =>
    samplePhoto(index, {
      takenAt: new Date(start + days * day + index * minutes).toISOString().slice(0, 19),
      dateFrom: 'photo',
    })
  const photos = [0, 1, 4.5, 9].flatMap((days, part) =>
    Array.from({ length: part === 2 ? 3 : 8 }, (_, index) => at(part * 10 + index, days)),
  )
  const book = {
    ...sampleBook(shapes.portrait, photos),
    title: 'Untitled book',
    albums: [{ id: 'a', name: 'Beach', photoIds: photos.slice(0, 9).map(({ id }) => id) }],
  }
  const make = (chapters: DraftChoices['chapters']) => {
    const { commands } = draftBook(book, { ...usualChoices, into: 'replace', chapters })
    return applyCommands(book, commands)
  }
  const dated = make('date')
  expect(dated.chapters.map(({ name }) => name)).toEqual(['1–5 June 2024', '10 June 2024'])
  expect(dated.title).toBe('1–10 June 2024')
  expect(make('album').chapters.map(({ name }) => name)).toEqual(['Beach', 'More photos'])
  expect(make('none').chapters).toEqual([])
})

test('redoing a spread goes through different layouts and keeps its photos', () => {
  const book = sampleBook(shapes.portrait, trip(80, 1))
  const drafted = applyCommands(
    book,
    draftBook(book, { ...usualChoices, into: 'replace' }).commands,
  )
  const openerAt = drafted.pages.findIndex(({ layoutId }) => layoutId === 'chapter-opener') - 1
  const at = drafted.pages.findIndex(
    ({ layoutId }, index) =>
      index % 2 === 1 && layoutId !== 'one-full' && drafted.pages[index + 1]?.layoutId,
  )
  const seen = new Set<string>()
  for (let turn = 0; turn < 6; turn++) {
    const next = applyCommands(drafted, redoSpread(drafted, pageId(drafted, at), turn))
    expect(placedOn(next).toSorted()).toEqual(placedOn(drafted).toSorted())
    seen.add(
      next.pages
        .slice(at, at + 2)
        .map(({ layoutId }) => layoutId)
        .join(' '),
    )
  }
  expect(seen.size).toBe(6)
  const opener = applyCommands(drafted, redoSpread(drafted, pageId(drafted, openerAt), 0))
  expect(opener.pages[openerAt + 1]).toEqual(drafted.pages[openerAt + 1])
  expect(seen).not.toContain(
    drafted.pages
      .slice(at, at + 2)
      .map(({ layoutId }) => layoutId)
      .join(' '),
  )
})

test('autoflow fills one layout in order and reports what does not fit', () => {
  const book = sampleBook(shapes.portrait, trip(100, 0))
  const grid = findLayout(layouts, 'four-grid') as Layout
  const draft = autoflow(book, grid, { photoIds: null, order: 'name', into: 'replace' })
  const next = applyCommands(book, draft.commands)
  expect(placedOn(next)).toEqual(draft.placed)
  expect(draft.placed).toEqual(
    draft.placed.toSorted((a, b) => Number(a.slice(6)) - Number(b.slice(6))),
  )
  expect(pageCountProblem(next)).toBeNull()
  const tight = { ...book, spec: { ...book.spec, size: '5x5' as const } }
  const one = findLayout(layouts, 'one-page') as Layout
  const over = autoflow(tight, one, { photoIds: null, order: 'date', into: 'replace' })
  expect(over.placed).toHaveLength(80)
  expectAccounted(tight, applyCommands(tight, over.commands), over)
})

const fieldsOn = (next: Book, page: Book['cover'] | undefined) =>
  (page?.objects ?? []).flatMap((object) =>
    object.kind === 'text'
      ? (next.stories[object.storyId]?.paragraphs ?? []).flatMap(({ runs }) =>
          runs.flatMap((run) => ('field' in run ? [run.field] : [])),
        )
      : [],
  )

test.each([
  ['', '', ['bookTitle']],
  ['', 'Ada', ['author', 'bookTitle']],
  ['By the sea', 'Ada', ['author', 'bookSubtitle', 'bookTitle']],
])('a draft with subtitle “%s” and author “%s” leaves no empty box', (subtitle, author, wanted) => {
  const book = { ...sampleBook(shapes.portrait, trip(40, 1)), subtitle, author }
  for (let seed = 1; seed <= 12; seed++) {
    const { commands } = draftBook(book, { ...usualChoices, into: 'replace', seed })
    const next = applyCommands(book, commands)
    expect(fieldsOn(next, next.pages[0]).toSorted()).toEqual(wanted)
    for (const field of fieldsOn(next, next.cover)) expect(wanted).toContain(field)
  }
})
