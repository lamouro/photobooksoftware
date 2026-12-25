import {
  allPages,
  applyChange,
  applyCommands,
  blankPage,
  type Book,
  type Box,
  bleedBox,
  createBook,
  deleteSpread,
  difference,
  duplicateSpread,
  includedProfiles,
  isBook,
  isWholeSpread,
  makeSpec,
  moveSpread,
  pageCountProblem,
  pageLeft,
  pageSheet,
  type PrinterProfile,
  sideOf,
  spreadIndexOf,
  spreadsOf,
} from '@photobook/core'
import { expect, test } from 'vitest'
import {
  applyLayout,
  arrange,
  layouts,
  magazineLayouts,
  planDraft,
  usualChoices,
} from '../src/index.ts'
import { samplePhoto } from './samples.ts'

const profile = includedProfiles[0]!
const magazine = (change: Partial<PrinterProfile> = {}): Book =>
  createBook(
    makeSpec({
      size: 'magazine',
      cover: 'softcover',
      paper: 'standard',
      profile: { ...profile, ...change },
    }),
    { title: 'Harbour' },
  )
const add = (book: Book, count: number) =>
  applyCommands(book, [
    { type: 'addPages', at: 2, pages: Array.from({ length: count }, () => blankPage()) },
  ])

test('a magazine is 8.5 by 11 in, with an issue and two inside covers', () => {
  const book = magazine()
  expect(book.spec.trim).toEqual({ width: 612, height: 792 })
  expect(isBook(book)).toBe(true)
  expect(book.issue?.number).toBe('Issue 1')
  expect(allPages(book)).toHaveLength(27)
  expect(isBook(JSON.parse(JSON.stringify(book)))).toBe(true)
})

test.each([
  [undefined, 24, [24, 28, 32]],
  [2, 24, [24, 26, 28, 30, 32]],
  [16, 32, [32]],
])('page counts follow a printer that adds %s pages at a time', (step, first, allowed) => {
  const book = magazine(step ? { magazineStep: step } : {})
  expect(book.pages).toHaveLength(first)
  const start = { ...book, pages: Array.from({ length: 24 }, () => blankPage()) }
  const counts = [24, 26, 28, 30, 32].filter(
    (count) =>
      pageCountProblem({
        ...start,
        pages: Array.from({ length: count }, () => blankPage()),
      }) === null,
  )
  expect(counts).toEqual(allowed)
})

test('pages are still added in pairs, and the check says how many are missing', () => {
  const book = add(magazine(), 2)
  expect(pageCountProblem(book)).toContain('Add 2 pages or delete 2')
  expect(pageCountProblem(add(book, 2))).toBeNull()
  expect(() => add(magazine(), 1)).toThrow('in pairs')
  expect(() => add(magazine(), 218)).toThrow('up to 240')
})

test('the inside covers face the first and last page and stay where they are', () => {
  const book = magazine()
  const { front, back } = book.insideCovers!
  const spreads = spreadsOf(book)
  const last = spreads.at(-1)!
  expect(spreads).toHaveLength(13)
  expect([spreads[0]?.left?.id, last.right?.id]).toEqual([front.id, back.id])
  expect([sideOf(book, front), sideOf(book, back)]).toEqual(['left', 'right'])
  expect([pageLeft(book, front), pageLeft(book, back)]).toEqual([-612, 0])
  expect([spreadIndexOf(book, front.id), spreadIndexOf(book, back.id)]).toEqual([-0, 12])
  expect(isWholeSpread(last)).toBe(false)
  expect(deleteSpread(last)).toEqual([])
  expect(moveSpread(book, 0, 3)).toEqual([])
  const copied = applyCommands(book, duplicateSpread(book, last))
  expect(copied.pages).toHaveLength(28)
  expect(copied.insideCovers).toBe(book.insideCovers)
})

test('an inside cover takes a layout, saves, and lets go of a photo that is removed', () => {
  const photo = samplePhoto(1)
  const book = { ...magazine(), photos: { [photo.id]: photo } }
  const { front } = book.insideCovers!
  const layout = magazineLayouts.find(({ id }) => id === 'magazine-quote-photo')!
  const { commands } = applyLayout(book, front.id, layout, { photoIds: [photo.id] })
  const next = applyCommands(book, commands)
  expect(next.insideCovers?.front.objects).toHaveLength(2)
  expect(applyChange(book, difference(book, next))).toEqual(next)
  const without = applyCommands(next, [{ type: 'deletePhotos', photoIds: [photo.id] }])
  expect(
    without.insideCovers?.front.objects.some((each) => each.kind === 'photo' && each.photoId),
  ).toBe(false)
  const textIds = next.insideCovers!.front.objects.filter(({ kind }) => kind === 'text')
  const cleared = applyCommands(next, [
    { type: 'deleteObjects', pageId: front.id, objectIds: textIds.map(({ id }) => id) },
  ])
  expect(Object.keys(cleared.stories)).toEqual([])
})

const isInside = (box: Box, room: Box) =>
  box.x >= room.x - 0.01 &&
  box.y >= room.y - 0.01 &&
  box.x + box.width <= room.x + room.width + 0.01 &&
  box.y + box.height <= room.y + room.height + 0.01
const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.01 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.01

test('magazines have 12 page layouts of their own, with two to four columns', () => {
  const pages = magazineLayouts.filter(({ kind }) => kind === 'page')
  expect(pages).toHaveLength(12)
  const all = [...layouts, ...magazineLayouts]
  expect(new Set(all.map(({ id }) => id)).size).toBe(all.length)
  expect(new Set(all.map(({ name }) => name)).size).toBe(all.length)
  const columns = new Set(
    pages.flatMap(({ slots }) =>
      slots.flatMap((slot) => (slot.kind === 'text' ? slot.columns : [])),
    ),
  )
  expect([...columns].toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4])
  const book = magazine()
  for (const layout of pages) {
    for (const page of [book.pages[1]!, book.insideCovers!.front, book.insideCovers!.back]) {
      const placed = arrange(book, page.id, layout)
      const sheet = pageSheet(book, page)
      const safe = { x: 18, y: 18, width: 576, height: 756 }
      for (const [index, { slot, whole }] of placed.entries()) {
        expect(isInside(whole, slot.bleed ? bleedBox(sheet) : safe), layout.id).toBe(true)
        for (const other of placed.slice(index + 1)) {
          if (slot.overlaps || other.slot.overlaps) continue
          expect(overlap(whole, other.whole), layout.id).toBe(false)
        }
      }
    }
  }
})

test('a draft fills whole steps of pages', () => {
  const photos = Array.from({ length: 90 }, (_, index) => samplePhoto(index))
  const book = { ...magazine(), photos: Object.fromEntries(photos.map((each) => [each.id, each])) }
  for (const pages of [null, 25, 30, 41]) {
    expect(planDraft(book, { ...usualChoices, pages }).pages % 4).toBe(0)
  }
})
