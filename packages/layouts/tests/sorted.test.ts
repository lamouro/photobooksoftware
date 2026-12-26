import { readFile } from 'node:fs/promises'
import {
  applyCommands,
  type Book,
  isBook,
  pageCountProblem,
  type Photo,
  photosOn,
} from '@photobook/core'
import { describePage } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import {
  draftBook,
  type DraftChoices,
  notInBook,
  planDraft,
  scorePhotos,
  themes,
  usualChoices,
} from '../src/index.ts'
import { pageId, sampleBook, samplePhoto, shapes } from './samples.ts'

const minutes = 60_000
const start = Date.UTC(2024, 5, 1, 9)
const mixes = [
  [1, 2, 4, 6],
  [1, 2],
  [2, 3],
  [5, 6],
  [1, 6],
  [2, 4, 6],
  [1, 2, 3, 4, 5, 6],
]
const singles = [1, 2, 3, 4, 5, 6].map((size) => [size])
const places = { square: shapes.square, portrait: shapes.portrait, landscape: shapes.landscape }

function photosOf(count: number, chapterLength: number): Photo[] {
  let time = start
  return Array.from({ length: count }, (_, index) => {
    const isBreak = index > 0 && index % chapterLength === 0
    time += (isBreak ? 5 * 24 * 60 : index % 7 === 3 ? 95 : 2) * minutes
    return samplePhoto(index, {
      takenAt: new Date(time).toISOString().slice(0, 19),
      dateFrom: 'photo',
      rating: (index * 13) % 6,
      analysis: {
        sharpness: 0.4 + ((index * 7) % 6) / 10,
        brightness: 0.5,
        lookalike: ((index * 2654435761) % 2 ** 32).toString(16).padStart(8, '0').repeat(2),
        faces: index % 4 ? [] : [{ x: 0.4, y: 0.3, width: 0.15, height: 0.2 }],
      },
    })
  })
}

const held = ({ objects }: Book['pages'][number]) =>
  objects.filter((object) => object.kind === 'photo' && object.photoId).length

const onCover = ({ cover }: Book) => cover.objects.map(({ id }) => id)

function make(book: Book, change: Partial<DraftChoices>) {
  const choices: DraftChoices = {
    ...usualChoices,
    into: 'replace',
    skipPoor: false,
    ...change,
  }
  const draft = draftBook(book, choices)
  const next = applyCommands(book, draft.commands)
  expect(isBook(next)).toBe(true)
  expect(pageCountProblem(next)).toBeNull()
  const { photos, pages, chapters } = planDraft(book, choices)
  expect([photos, pages, chapters]).toEqual([draft.photos, draft.pages, draft.chapters])
  const earlier = draft.leftOut.filter(({ reason }) => reason === 'alreadyUsed').length
  const placed = next.pages.reduce((all, page) => all + held(page), 0)
  expect(placed).toBe(draft.photos + earlier)
  return { draft, next }
}

function expectCounts(next: Book, perPage: number[], locked: number[] = []) {
  const chapterStarts = next.chapters
    .map(({ startPageId }) => next.pages.findIndex(({ id }) => id === startPageId))
    .toSorted((a, b) => a - b)
  const counts = next.pages.map(held)
  const lastUsed = counts.findLastIndex((count, index) => count > 0 && !locked.includes(index))
  const free = counts.flatMap((_, index) => (locked.includes(index) ? [] : [index]))
  const opening = new Set(
    chapterStarts.flatMap((at) => (counts[at] === 1 ? [at, free[free.indexOf(at) + 1]] : [at])),
  )
  const ends = new Set([
    lastUsed,
    ...chapterStarts.map((at) => free.findLast((index) => index < at)),
  ])
  let run: number[] = []
  counts.forEach((count, index) => {
    if (index === 0 || index > lastUsed || locked.includes(index)) return
    if (perPage.length > 1) {
      run = run[0] === count ? [...run, count] : [count]
      expect(
        run.length,
        `page ${index + 1} of ${perPage.join()}: ${counts.join()}`,
      ).toBeLessThanOrEqual(count ? 3 : 1)
    }
    if (opening.has(index)) return
    if (ends.has(index)) {
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(Math.max(...perPage) + (perPage.length > 1 ? 0 : 1))
      return
    }
    expect(perPage, `page ${index + 1}`).toContain(count)
  })
  return counts
}

for (const [name, spec] of Object.entries(places)) {
  test.each([...singles, ...mixes].map((perPage) => [perPage]))(
    `200 photos on ${name} pages, %j to a page, keep the counts`,
    (perPage) => {
      for (const [chapterLength, chapters] of [
        [200, 'none'],
        [23, 'date'],
        [70, 'date'],
      ] as const) {
        const book = sampleBook(spec, photosOf(200, chapterLength))
        const { draft, next } = make(book, { perPage, chapters })
        expect(draft.photos).toBe(200)
        const counts = expectCounts(next, perPage)
        for (const size of perPage) expect(counts).toContain(size)
      }
    },
  )
}

test('books of every size keep the counts', { timeout: minutes }, () => {
  const spec = Object.values(places)
  for (const [at, perPage] of [...singles, ...mixes].entries()) {
    for (const count of [1, 2, 3, 7, 11, 19, 26, 38, 53, 90, 141, 333, 700, 1000]) {
      const chapterLength = [5, 9, 31, 1000][(at + count) % 4] ?? 9
      const book = sampleBook(spec[(at + count) % 3], photosOf(count, chapterLength))
      const { draft, next } = make(book, { perPage, seed: at + count })
      const counts = expectCounts(next, perPage)
      expect(draft.photos + draft.leftOut.length).toBe(count)
      if (draft.leftOut.length) expect(draft.blankPages).toBeLessThan(3)
      if (draft.photos >= 4 * perPage.reduce((a, b) => a + b) * Math.max(1, draft.chapters)) {
        for (const size of perPage) expect(counts).toContain(size)
      }
    }
  }
})

test('short chapters together use every ticked number', { timeout: minutes }, () => {
  for (const perPage of mixes) {
    const enough = 2 * perPage.reduce((a, b) => a + b)
    for (const chapterLength of [7, 10, 13, 19]) {
      for (const count of [40, 70, 100].filter((each) => each >= enough)) {
        const book = sampleBook(shapes.square, photosOf(count, chapterLength))
        const { draft, next } = make(book, { perPage, seed: count })
        expect(draft.photos).toBe(count)
        const counts = expectCounts(next, perPage)
        const label = `${count} by ${chapterLength}, ${perPage.join()}: ${counts.join()}`
        for (const size of perPage) expect(counts, label).toContain(size)
      }
    }
  }
})

test('no photo is left out only to use a ticked number', () => {
  const book = sampleBook(shapes.square, photosOf(90, 18))
  const { draft } = make(book, { pages: 22 })
  expect([draft.photos, draft.leftOut]).toEqual([90, []])
})

test('photos count as left out only when they are not in the book', () => {
  const photos = photosOf(60, 1000).map((photo, index) => ({ ...photo, hidden: index === 5 }))
  const plain = sampleBook(shapes.portrait, photosOf(60, 1000))
  const { next } = make(plain, { perPage: [2] })
  const book = { ...next, photos: Object.fromEntries(photos.map((photo) => [photo.id, photo])) }
  const picked = photos.slice(0, 40).map(({ id }) => id)
  for (const change of [{ after: pageId(book, 7) }, { into: 'end' as const }]) {
    const choices = { ...usualChoices, into: 'replace' as const, picked, ...change }
    const draft = draftBook(book, choices)
    const used = photosOn(applyCommands(book, draft.commands))
    const missing = photos.flatMap(({ id }) => (used.has(id) ? [] : [id]))
    const out = notInBook(draft.leftOut).map(({ photoId }) => photoId)
    expect(out.toSorted()).toEqual(missing.toSorted())
    expect(notInBook(planDraft(book, choices).leftOut)).toHaveLength(out.length)
  }
})

test('an asked page count is kept by using larger or smaller ticked numbers', () => {
  const book = sampleBook(shapes.portrait, photosOf(120, 1000))
  const average = (pages: number) => {
    const { draft, next } = make(book, { pages, chapters: 'none' })
    expect([draft.pages, draft.photos, draft.blankPages]).toEqual([pages, 120, 0])
    expectCounts(next, usualChoices.perPage)
    return draft.photos / (pages - 1)
  }
  expect(average(28)).toBeGreaterThan(average(60))
})

test('locked pages keep their place and the sorted pages keep their counts', () => {
  for (const perPage of [...singles, ...mixes]) {
    const empty = sampleBook(shapes.landscape, photosOf(90, 25))
    const locked = [4, 7, 8, 12]
    const book = applyCommands(
      empty,
      locked.map((index) => ({
        type: 'changePage' as const,
        pageId: pageId(empty, index),
        values: { locked: true },
      })),
    )
    const { next } = make(book, { perPage })
    for (const index of locked) expect(next.pages[index]).toEqual(book.pages[index])
    expectCounts(next, perPage, locked)
  }
})

test('more photos than fit: the lowest scores are left out', () => {
  const book = sampleBook(shapes.portrait, photosOf(1000, 1000))
  const { draft, next } = make(book, { perPage: [1], chapters: 'none' })
  expectCounts(next, [1])
  const scores = scorePhotos(Object.values(book.photos))
  const lowestPlaced = Math.min(...draft.placed.map((id) => scores.get(id) ?? 0))
  expect(draft.leftOut.every(({ reason }) => reason === 'noRoom')).toBe(true)
  for (const { photoId } of draft.leftOut) {
    expect(scores.get(photoId)).toBeLessThanOrEqual(lowestPlaced)
  }
})

test('picked photos are the only ones placed, and the rest say why', () => {
  const photos = photosOf(40, 1000)
  photos[3] = {
    ...(photos[3] as Photo),
    analysis: { ...photos[3]?.analysis, sharpness: 0.05 } as Photo['analysis'],
  }
  const book = sampleBook(shapes.portrait, photos)
  const picked = photos.flatMap(({ id }, index) => (index % 2 ? [] : [id]))
  const { draft } = make(book, { picked })
  expect(draft.placed.toSorted()).toEqual(picked.toSorted())
  expect(draft.leftOut).toContainEqual({ photoId: 'photo-3', reason: 'blurry' })
  expect(draft.leftOut).toContainEqual({ photoId: 'photo-5', reason: 'notPicked' })
})

test('sorting again from a page leaves it and the pages before it as they are', () => {
  const book = sampleBook(shapes.portrait, photosOf(120, 30))
  const { next: first } = make(book, { perPage: [2] })
  const pages = first.pages.map((page, index) => (index === 20 ? { ...page, locked: true } : page))
  const sorted = { ...first, pages }
  for (const at of [0, 5, 6, 13, 30]) {
    const { next, draft } = make(sorted, { perPage: [4], after: pageId(sorted, at) })
    expect(next.pages.slice(0, at + 1)).toEqual(sorted.pages.slice(0, at + 1))
    expect(next.pages[20]).toEqual(sorted.pages[20])
    expect(onCover(next)).toEqual(onCover(sorted))
    expect(next.title).toBe(sorted.title)
    const names = next.chapters.map(({ name }) => name)
    expect(new Set(names).size).toBe(names.length)
    const placed = next.pages.flatMap(({ objects }) =>
      objects.flatMap((object) => (object.kind === 'photo' ? (object.photoId ?? []) : [])),
    )
    expect(new Set(placed).size).toBe(120)
    expect(draft.leftOut.every(({ reason }) => reason === 'alreadyUsed')).toBe(true)
  }
})

const theme = (id: string) => themes.find((each) => each.id === id)!

test('pages that stay look the same when another theme is chosen', async () => {
  const book = sampleBook(shapes.portrait, photosOf(60, 30))
  const { next: plain } = make(book, { perPage: [2], theme: theme('gallery-wall') })
  const first = { ...plain, pageNumbers: { ...plain.pageNumbers, shown: true } }
  const fonts = new Fonts()
  for (const { styles = [] } of themes) {
    await fonts.load(Object.fromEntries(styles.map((style) => [style.id, style])), [], (file) =>
      readFile(`packages/text/fonts/${file}`),
    )
  }
  const drawn = (from: Book, amount: number) =>
    from.pages.slice(0, amount).map((page) => describePage(from, page, fonts).items)
  const night = { perPage: [4], theme: theme('night-drive') }
  const after = pageId(first, 6)
  const { next: again, draft } = make(first, { ...night, after })
  expect(again.theme?.id).toBe('night-drive')
  expect(drawn(again, 7)).toEqual(drawn(first, 7))
  expect(drawn(make(again, { ...night, after }).next, 7)).toEqual(drawn(first, 7))
  expect(make(first, { ...night, after }).draft.commands).toEqual(draft.commands)

  const some = Object.keys(book.photos).slice(0, 20)
  const { next: half } = make(book, { photoIds: some, theme: theme('gallery-wall') })
  const { next: whole } = make(half, { ...night, into: 'end' })
  expect(whole.pages.length).toBeGreaterThan(half.pages.length)
  expect(drawn(whole, half.pages.length)).toEqual(drawn(half, half.pages.length))
})
