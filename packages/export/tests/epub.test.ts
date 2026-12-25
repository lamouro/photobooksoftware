import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Book } from '@photobook/core'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import { filesInZip } from './zip.ts'
import { exportEbook, type ExportRequest } from '../src/index.ts'
import { bookWith, frame, rectangle, requestFor, textBox } from './books.ts'
import { canCheck, epubProblems } from './epub-checker.ts'

vi.setConfig({ testTimeout: 180_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ebooks-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const make = async (request: ExportRequest & { range?: { from: number; to: number } }) => {
  const result = await exportEbook(request)
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  return result.paths[0] ?? ''
}
const words = async (path: string, file: string) =>
  (await filesInZip(path)).get(file)?.toString('utf8') ?? ''

const hard = '<Tides> & "Łódź" \u0007 ]]> \ud800'
const awkward = (): Book => ({
  ...bookWith([[textBox(), frame({})], [], [rectangle('fill', black, 200)]], hard),
  title: hard,
  subtitle: hard,
  author: hard,
  chapters: [{ id: 'one', name: hard, startPageId: 'page1' }],
})
const black = { space: 'rgb', r: 0, g: 0, b: 0 } as const

test.skipIf(!canCheck).each([
  ['every kind of page', () => pageBook(7)],
  ['awkward words', awkward],
  ['no chapters and no names', () => ({ ...bookWith([[]]), author: '', chapters: [] })],
])('the standard checker finds nothing wrong with %s', async (_name, book) => {
  const path = await make(requestFor({ ...book(), id: randomUUID() }, folder))
  expect(await epubProblems(path)).toEqual([])
})

test.skipIf(!canCheck)('the standard checker does find a broken book', async () => {
  const path = join(folder, 'broken.epub')
  writeFileSync(path, 'not a book')
  expect((await epubProblems(path)).length).toBeGreaterThan(0)
})

test('holds the front, every page and the back, on the sides of the printed book', async () => {
  const path = await make(requestFor(pageBook(4), folder))
  const list = await words(path, 'book/book.opf')
  const sides = [...list.matchAll(/<itemref idref="page-\d+" properties="([^"]+)"/g)]
  expect(sides.map(([, side]) => side)).toEqual([
    'rendition:page-spread-center',
    'page-spread-right',
    'page-spread-left',
    'page-spread-right',
    'page-spread-left',
    'rendition:page-spread-center',
  ])
  expect(await words(path, 'book/contents.xhtml')).toContain('<a href="page-0002.xhtml">Arrival')
})

test('a range keeps its sides and leaves the cover out', async () => {
  const path = await make({ ...requestFor(pageBook(4), folder), range: { from: 2, to: 3 } })
  const list = await words(path, 'book/book.opf')
  expect(list.match(/page-spread-\w+/g)).toEqual(['page-spread-left', 'page-spread-right'])
})

test('a page looks like the page and its words can be found and read aloud', async () => {
  const book = bookWith([[rectangle('fill', { ...black, r: 200 }, 100, 0), textBox()]])
  const path = await make(requestFor(book, folder))
  const files = await filesInZip(path)
  const page = files.get('book/page-0002.xhtml')?.toString('utf8')
  expect(page).toContain('width=500, height=420')
  expect(page).toContain('Low tide at the harbour')
  const picture = sharp(files.get('book/page-0002.jpg'))
  const { width } = await picture.metadata()
  expect(width).toBe(Math.ceil((500 / 72) * 200))
  const [r = 0, g = 0] = await picture
    .extract({ left: 40, top: 200, width: 1, height: 1 })
    .raw()
    .toBuffer()
  expect(r).toBeGreaterThan(180)
  expect(g).toBeLessThan(20)
})

test('nothing is left behind or replaced', async () => {
  const request = requestFor(pageBook(1), folder)
  await make(request)
  expect(await make(request)).toMatch(/ \(2\)\.epub$/)
  const stop = new AbortController()
  const cancelled = await exportEbook({
    ...request,
    signal: stop.signal,
    onProgress: ({ done }) => done === 1 && stop.abort(),
  })
  expect(cancelled.kind).toBe('cancelled')
  expect(readdirSync(folder)).toHaveLength(2)
})

test('the contents follow the pages, whatever order the chapters were added in', async () => {
  const chapters = [
    { id: 'b', name: 'Second', startPageId: 'page2' },
    { id: 'a', name: 'First', startPageId: 'page1' },
    { id: 'c', name: 'Also second', startPageId: 'page2' },
  ]
  const book = { ...bookWith([[], [], []]), id: randomUUID(), chapters }
  const path = await make(requestFor(book, folder))
  const list = await words(path, 'book/contents.xhtml')
  expect(
    Array.from(list.matchAll(/href="page-(\d+)[^>]*>([^<]*)/g), ([, page, name]) => [page, name]),
  ).toEqual([
    ['0001', book.title],
    ['0003', 'First'],
    ['0004', 'Second'],
    ['0004', 'Also second'],
  ])
  if (canCheck) expect(await epubProblems(path)).toEqual([])
})
