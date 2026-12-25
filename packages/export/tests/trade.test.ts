import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, type Book } from '@photobook/core'
import { layoutBox } from '@photobook/render'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { keepInStep } from '../../layouts/src/index.ts'
import {
  drawnLetters,
  fonts,
  prose,
  storyLetters,
  storyOf,
  textBook,
} from '../../layouts/tests/long-text.ts'
import { exportPrint } from '../src/index.ts'
import { ink, rectangle, requestFor } from './books.ts'
import { inspect, poppler } from './inspector.ts'

vi.setConfig({ testTimeout: 540_000, hookTimeout: 240_000 })

const [inside, outside, upright] = [0.75 * 72, 0.5 * 72, 0.75 * 72]
const near = 0.1
let folder = ''
let book: Book
beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'trade-'))
  book = await textBook(prose(382))
})
afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const inMono = (from: Book): Book => ({ ...from, spec: { ...from.spec, inside: 'mono' } })

async function pagesOf(from: Book) {
  const result = await exportPrint(requestFor(from, folder))
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  return result.paths[0]!
}

test('a 200 page text book exports with every word inside mirrored margins', async () => {
  expect(book.pages).toHaveLength(200)
  expect(keepInStep(book, fonts)).toEqual([])
  const { id } = storyOf(book)
  expect(drawnLetters(book, id)).toBe(storyLetters(book, id))
  for (const [index, page] of book.pages.entries()) {
    for (const box of page.objects) {
      if (box.kind !== 'text') continue
      const [left, right] = index % 2 ? [outside, inside] : [inside, outside]
      expect([box.x, box.y]).toEqual([left, upright])
      expect(box.x + box.width).toBeCloseTo(6 * 72 - right)
      for (const { x, width } of layoutBox(book, page, box, fonts).lines) {
        expect(x).toBeGreaterThanOrEqual(-near)
        expect(x + width).toBeLessThanOrEqual(box.width + near)
      }
    }
  }

  const path = await pagesOf(book)
  const { pages } = await inspect(path)
  expect(pages).toHaveLength(200)
  const words = poppler('pdftotext', '-bbox', path, join(folder, 'words.html'))
  if (words === null) return
  const shown = readFileSync(join(folder, 'words.html'), 'utf8').split('<page ').slice(1)
  expect(shown).toHaveLength(200)
  let count = 0
  for (const [index, page] of shown.entries()) {
    const { media, trim } = pages[index]!
    const [start, end] = [trim[0]! - media[0]!, trim[2]! - media[0]!]
    const [left, right] = index % 2 ? [outside, inside] : [inside, outside]
    for (const [, from, to] of page.matchAll(/xMin="([\d.]+)".*?xMax="([\d.]+)"/g)) {
      count += 1
      expect(Number(from)).toBeGreaterThan(start + left - 1)
      expect(Number(to)).toBeLessThan(end - right + 1)
    }
  }
  expect(count).toBeGreaterThanOrEqual(382 * 80)
})

test('black and white pages print text and shapes with black ink alone', async () => {
  const [first] = book.pages
  const colored = applyCommands(inMono(book), [
    { type: 'addObjects', pageId: first!.id, objects: [rectangle('red', ink(0, 100, 100, 0), 40)] },
  ])
  const short: Book = { ...colored, pages: colored.pages.slice(0, 2) }
  const { pages } = await inspect(await pagesOf(short))
  const fills = [...pages[0]!.fills, ...pages[0]!.text.map(({ fill }) => fill)]
  expect(fills.length).toBeGreaterThan(1)
  for (const fill of fills) expect(fill).toMatch(/^0 0 0 [\d.]+ k$/)
})
