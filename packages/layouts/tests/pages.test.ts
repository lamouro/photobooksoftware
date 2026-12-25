import {
  addSpread,
  applyCommands,
  type Book,
  type Command,
  deleteSpread,
  duplicateSpread,
  isJoined,
  moveSpread,
  photosOn,
  sideOf,
  spreadsOf,
  swapSides,
} from '@photobook/core'
import { expect, test } from 'vitest'
import {
  draftBook,
  fillEmpty,
  findLayout,
  layouts,
  layOut,
  takeFromTray,
  trayOf,
  usualChoices,
} from '../src/index.ts'
import { sampleBook, samplePhoto, shapes } from './samples.ts'

const photos = Array.from({ length: 40 }, (_, index) => samplePhoto(index))
const plain = sampleBook(shapes.portrait, photos)
const book = applyCommands(plain, draftBook(plain, { ...usualChoices, into: 'replace' }).commands)
const run = (commands: Command[], from: Book = book) => applyCommands(from, commands)
const ids = ({ pages }: Book) => pages.map(({ id }) => id)
const layout = (id: string) => findLayout(layouts, id)!

test('spreads are added, moved and deleted in pairs', () => {
  const added = run(addSpread(book, 3))
  expect(added.pages).toHaveLength(book.pages.length + 2)
  expect(ids(added).toSpliced(5, 2)).toEqual(ids(book))
  const moved = run(moveSpread(book, 2, 4))
  expect(ids(moved).slice(7, 9)).toEqual(ids(book).slice(3, 5))
  expect(moved.pages.map(({ order }) => order)).toEqual(book.pages.map(({ order }) => order))
  for (const page of moved.pages.slice(7, 9)) {
    expect(sideOf(moved, page)).toBe(
      sideOf(
        book,
        book.pages.find(({ id }) => id === page.id)!,
      ),
    )
  }
  expect(moveSpread(book, 0, 3)).toEqual([])
  expect(ids(run(deleteSpread(spreadsOf(added)[3]!), added))).toEqual(ids(book))
  expect(deleteSpread(spreadsOf(book)[0]!)).toEqual([])
})

test('a duplicated spread has its own objects and words', () => {
  const index = spreadsOf(book).findIndex(({ left }) =>
    left?.objects.some(({ kind }) => kind === 'photo'),
  )
  const copied = run(duplicateSpread(book, spreadsOf(book)[index]!))
  const [first, second] = [spreadsOf(copied)[index]!, spreadsOf(copied)[index + 1]!]
  expect(second.left?.objects).toHaveLength(first.left?.objects.length ?? 0)
  const own = new Set(first.left?.objects.map(({ id }) => id))
  expect(second.left?.objects.some(({ id }) => own.has(id))).toBe(false)
})

test('swapping sides twice gives the same pages back', () => {
  const index = spreadsOf(book).findIndex(
    (spread) => spread.left?.objects.length && spread.right?.objects.length && !isJoined(spread),
  )
  const once = run(swapSides(book, spreadsOf(book)[index]!))
  expect(ids(once)).not.toEqual(ids(book))
  const twice = run(swapSides(once, spreadsOf(once)[index]!), once)
  expect(ids(twice)).toEqual(ids(book))
})

test('photos that no longer fit wait in the tray and come back', () => {
  const page = book.pages.find(
    ({ objects }) => objects.filter(({ kind }) => kind === 'photo').length > 2,
  )!
  const single = run(layOut(book, page.id, layout('one-page')))
  const waiting = trayOf(single, [page.id])
  expect(new Set([...photosOn(single), ...waiting])).toEqual(photosOn(book))
  const back = run(layOut(single, page.id, layout('four-grid')), single)
  expect(trayOf(back, [page.id]).length).toBeLessThan(waiting.length)
  const removed = run(takeFromTray(single, [page.id], waiting[0]!), single)
  expect(trayOf(removed, [page.id])).toEqual(waiting.slice(1))
})

test('empty frames fill with photos the book does not show yet', () => {
  const page = plain.pages[3]!
  const empty = run(layOut(plain, page.id, layout('four-grid')), plain)
  const filled = run(fillEmpty(empty, page.id), empty)
  expect(photosOn(filled).size).toBe(4)
})
