import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createBook } from '@photobook/core'
import { expect, test } from 'vitest'
import { spec } from '../../../../packages/core/tests/sample-book.ts'
import { temporaryFolder } from '../../tests/books/testing.ts'
import { background, type Placement, placeWindow } from './placement.ts'
import { RecentBooks } from './recent.ts'

const main = { x: 0, y: 0, width: 1920, height: 1040 }
const second = { x: 1920, y: 0, width: 2560, height: 1400 }
const saved: Placement = { x: 2000, y: 100, width: 1300, height: 900, maximized: true }

test('a window opens where it was, and centered on the main screen when that screen is gone', () => {
  expect(placeWindow(undefined, main, [main])).toEqual({
    x: 320,
    y: 120,
    width: 1280,
    height: 800,
    maximized: false,
  })
  expect(placeWindow(saved, main, [main, second])).toEqual(saved)
  expect(placeWindow(saved, main, [main])).toEqual({ ...saved, x: 310, y: 70 })
  const above = { ...saved, x: 100, y: -50 }
  expect(placeWindow(above, main, [main]).y).toBe(70)
  const barely = { ...saved, x: 1900, y: 10 }
  expect(placeWindow(barely, main, [main]).x).toBe(310)
})

test('a window is never smaller than 1100 by 700, and fits a smaller screen when it can', () => {
  expect(placeWindow({ ...saved, width: 300, height: 200 }, main, [second])).toMatchObject({
    width: 1100,
    height: 700,
  })
  const laptop = { x: 0, y: 0, width: 1200, height: 720 }
  expect(placeWindow({ ...saved, width: 2500, height: 1400 }, laptop, [laptop])).toMatchObject({
    x: 0,
    y: 0,
    width: 1200,
    height: 720,
  })
})

test('the window color before the page is ready is the surface color', () => {
  const tokens = readFileSync(join(import.meta.dirname, '../renderer/tokens.css'), 'utf8')
  expect(tokens).toContain(`--surface: light-dark(${background.light}, ${background.dark})`)
})

test('recent books are newest first, at most 24, and survive a restart', async () => {
  const folder = temporaryFolder()
  const recent = new RecentBooks(folder)
  const pathOf = (index: number) => join(folder, `Book ${index}.pbook`)
  for (let index = 0; index < 30; index += 1) {
    if (index % 2) writeFileSync(pathOf(index), '')
    recent.put(pathOf(index), createBook(spec, { title: `Book ${index}` }), 1000 + index)
  }
  const list = await new RecentBooks(folder).list()
  expect(list.map(({ title }) => title)).toEqual(
    Array.from({ length: 24 }, (_, index) => `Book ${29 - index}`),
  )
  expect(list.map(({ missing }) => missing)).toEqual(
    Array.from({ length: 24 }, (_, index) => index % 2 === 1),
  )
  expect(list[0]).toMatchObject({ size: '8x10', pages: 20, openedAt: 1029, cover: null })
  recent.put(pathOf(10), createBook(spec, { title: 'Again' }), 5000)
  expect((await recent.list())[0]?.title).toBe('Again')
})

test('covers follow their book and go when it leaves the list', async () => {
  const folder = temporaryFolder()
  const recent = new RecentBooks(folder)
  const [from, to] = ['A', 'B'].map((name) => join(folder, `${name}.pbook`))
  recent.putCover(from!, Buffer.from('early'))
  expect(existsSync(join(folder, 'Covers'))).toBe(false)
  recent.put(from!, createBook(spec), 1)
  recent.putCover(from!, Buffer.from('picture'))
  recent.move(from!, to!)
  const [moved] = await recent.list()
  expect(recent.path(moved!.id)).toBe(to)
  expect(moved?.cover).toContain(`/covers/${moved?.id}`)
  expect(readFileSync(recent.coverFile(moved!.id)!, 'utf8')).toBe('picture')
  recent.remove(moved!.id)
  expect(await recent.list()).toEqual([])
  expect(readdirSync(join(folder, 'Covers'))).toEqual([])
  expect(recent.coverFile('../settings')).toBeUndefined()
})

test('a damaged list starts empty', async () => {
  const folder = temporaryFolder()
  writeFileSync(join(folder, 'recent-books.json'), '[{"path": 5}, 7')
  expect(await new RecentBooks(folder).list()).toEqual([])
  rmSync(join(folder, 'recent-books.json'))
  expect(await new RecentBooks(folder).list()).toEqual([])
})
