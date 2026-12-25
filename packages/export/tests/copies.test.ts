import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Book } from '@photobook/core'
import { printedColor } from '@photobook/render'
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import {
  exportForIllustrator,
  exportHomeSheets,
  exportPictures,
  exportPrint,
  type ExportResult,
  exportShared,
  printColors,
} from '../src/index.ts'
import { homeSheets } from '../src/sheets.ts'
import { bookWith, frame, parts, rectangle, requestFor, withProfile } from './books.ts'

vi.setConfig({ testTimeout: 120_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'copies-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const done = (result: ExportResult) => {
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  return result
}
const red = { space: 'rgb', r: 200, g: 30, b: 30 } as const
const blue = { space: 'rgb', r: 30, g: 60, b: 200 } as const
const colored = (count: number): Book =>
  bookWith(
    Array.from({ length: count }, (_, index) => [
      rectangle(`fill${index}`, index % 2 ? red : blue, 400, 0),
    ]),
  )
const { width: trimWidth, height: trimHeight } = pageBook(1).spec.trim
const share = { spreads: false, watermark: '' }

const pagesWithText = async (path: string) => {
  const pdf = await PDFDocument.load(readFileSync(path))
  return pdf.getPages().map(({ node }) => {
    const fonts = node.Resources()?.lookup(PDFName.of('Font'))
    return fonts instanceof PDFDict && fonts.keys().length > 0
  })
}

describe('sharing PDF', () => {
  test('has the cover and every page at its trimmed size', async () => {
    const { paths } = done(await exportShared({ ...requestFor(pageBook(6), folder), ...share }))
    expect(paths).toEqual([join(folder, 'A week by the sea.pdf')])
    const pdf = await PDFDocument.load(readFileSync(paths[0]!))
    expect(pdf.getPageCount()).toBe(7)
    const { width, height } = pdf.getPage(1).getSize()
    expect(width).toBeCloseTo(trimWidth, 1)
    expect(height).toBeCloseTo(trimHeight, 1)
    expect(pdf.getPage(0).getWidth()).toBeGreaterThan(2 * trimWidth)
  })

  test('spreads put facing pages side by side, and a range keeps their sides', async () => {
    const request = { ...requestFor(colored(6), folder), watermark: '', spreads: true }
    const all = done(await exportShared(request))
    const pdf = await PDFDocument.load(readFileSync(all.paths[0]!))
    const widths = pdf.getPages().map((page) => Math.round(page.getWidth() / trimWidth))
    expect(widths.slice(1)).toEqual([1, 2, 2, 1])
    const some = done(await exportShared({ ...request, range: { from: 3, to: 5 } }))
    const part = await PDFDocument.load(readFileSync(some.paths[0]!))
    expect(part.getPages().map((page) => Math.round(page.getWidth() / trimWidth))).toEqual([1, 2])
  })

  test('a watermark covers the middle of each page and can be any text', async () => {
    const empty = bookWith([[]])
    const book = { ...empty, pageNumbers: { ...empty.pageNumbers, shown: false } }
    const plain = done(await exportShared({ ...requestFor(book, folder), ...share }))
    const marked = done(
      await exportShared({
        ...requestFor(book, folder),
        spreads: false,
        watermark: 'Proof Δοκιμή (1)',
      }),
    )
    expect(marked.paths[0]).toMatch(/ \(2\)\.pdf$/)
    expect(await pagesWithText(plain.paths[0]!)).toEqual([false, false])
    expect(await pagesWithText(marked.paths[0]!)).toEqual([true, true])
  })

  test('is much smaller than the print file', async () => {
    const book = pageBook(4)
    const print = done(await exportPrint(requestFor(book, folder)))
    const shared = done(await exportShared({ ...requestFor(book, folder), ...share }))
    expect(readFileSync(shared.paths[0]!).length).toBeLessThan(
      readFileSync(print.paths[0]!).length / 2,
    )
  })
})

describe('pictures', () => {
  const picture = { spreads: false, format: 'jpg', density: 72 } as const

  test.each([
    ['jpg', 'jpeg', 72],
    ['png', 'png', 150],
    ['jpg', 'jpeg', 300],
  ] as const)(
    '%s pages have the size and colors of the page at the chosen DPI',
    async (format, kind, density) => {
      const request = { ...requestFor(colored(2), folder), spreads: false, format, density }
      const { paths } = done(await exportPictures(request))
      expect(readdirSync(paths[0]!).toSorted()).toEqual(
        ['Cover', 'Page 1', 'Page 2'].map((name) => `${name}.${format}`),
      )
      const file = sharp(join(paths[0]!, `Page 1.${format}`))
      const { width, height, density: written, format: found } = await file.metadata()
      expect(found).toBe(kind)
      expect(written).toBe(density)
      expect(Math.abs((width ?? 0) - (trimWidth * density) / 72)).toBeLessThanOrEqual(1)
      expect(Math.abs((height ?? 0) - (trimHeight * density) / 72)).toBeLessThanOrEqual(1)
      const spot = Math.round((100 * density) / 72)
      const { dominant } = await file
        .extract({ left: spot, top: spot, width: 20, height: 20 })
        .stats()
      expect(Math.abs(dominant.b - 200)).toBeLessThan(12)
    },
  )

  test('a spread shows both pages and nothing runs over the middle', async () => {
    const book = colored(3)
    const request = {
      ...requestFor(book, folder),
      ...picture,
      spreads: true,
      format: 'png' as const,
    }
    const { paths } = done(await exportPictures(request))
    expect(readdirSync(paths[0]!).toSorted()).toEqual(['Cover.png', 'Page 1.png', 'Pages 2-3.png'])
    const file = join(paths[0]!, 'Pages 2-3.png')
    const colorAt = async (left: number) => {
      const spot = await sharp(file)
        .extract({ left, top: 100, width: 1, height: 1 })
        .raw()
        .toBuffer()
      return [...spot.subarray(0, 3)]
    }
    expect(await colorAt(10)).toEqual([200, 30, 30])
    expect(await colorAt(Math.round(trimWidth) + 10)).toEqual([30, 60, 200])
  })
})

test('Illustrator can take a range, with the real page numbers and no cover', async () => {
  const book = withProfile(colored(6), { exportedCover: { width: 1500, height: 600 } })
  const { paths, coverLeftOut } = done(
    await exportForIllustrator({ ...requestFor(book, folder), range: { from: 3, to: 4 } }),
  )
  expect(coverLeftOut).toBe(true)
  const script = readFileSync(join(paths[0]!, 'Build in Illustrator.jsx'), 'utf8')
  expect(script.match(/"name":"Page \d+"/g)).toEqual(['"name":"Page 3"', '"name":"Page 4"'])
  const pdf = await PDFDocument.load(readFileSync(join(paths[0]!, 'book.pdf')))
  expect(pdf.getPageCount()).toBe(2)
})

test('order notes are written beside the print files and share their number', async () => {
  const request = { ...requestFor(colored(2), folder), notes: 'Size: 8 × 10 in' }
  writeFileSync(join(folder, 'order-notes.txt'), 'mine')
  const { paths } = done(await exportPrint(request))
  expect(paths).toEqual(['pages (2).pdf', 'order-notes (2).txt'].map((name) => join(folder, name)))
  expect(readFileSync(paths[1]!, 'utf8')).toBe('Size: 8 × 10 in')
  expect(readFileSync(join(folder, 'order-notes.txt'), 'utf8')).toBe('mine')
})

test.each([
  [
    'share',
    (book: Book, signal: AbortSignal, onProgress: () => void) =>
      exportShared({ ...requestFor(book, join(folder, 'new'), { signal, onProgress }), ...share }),
  ],
  [
    'pictures',
    (book: Book, signal: AbortSignal, onProgress: () => void) =>
      exportPictures({
        ...requestFor(book, join(folder, 'new'), { signal, onProgress }),
        spreads: false,
        format: 'png',
        density: 72,
      }),
  ],
] as const)('cancelling the %s export leaves nothing behind', async (_name, start) => {
  const stop = new AbortController()
  let steps = 0
  const result = await start(pageBook(8), stop.signal, () => {
    steps++
    if (steps === 3) stop.abort()
  })
  expect(result).toEqual({ kind: 'cancelled' })
  expect(existsSync(join(folder, 'new'))).toBe(false)
})

test('a missing photo stops the sharing PDF and says which one', async () => {
  const book = bookWith([[frame({})]])
  const result = await exportShared({
    ...requestFor(book, folder, { readPhoto: () => null }),
    ...share,
  })
  expect(result).toMatchObject({ kind: 'failed', reason: 'missingPhoto', photoId: 'photo0' })
  expect(readdirSync(folder)).toEqual([])
})

test('home sheets follow booklet order when folded together', () => {
  const pages = Array.from({ length: 8 }, (_, index) => index + 1)
  expect(homeSheets(pages, 'booklet')).toEqual([
    [8, 1],
    [2, 7],
    [6, 3],
    [4, 5],
  ])
  expect(homeSheets(pages.slice(0, 6), 'booklet')).toEqual([
    [null, 1],
    [2, null],
    [6, 3],
    [4, 5],
  ])
  expect(homeSheets(pages.slice(0, 3), 'twoUp')).toEqual([
    [1, 2],
    [3, null],
  ])
  expect(homeSheets(pages.slice(0, 2), 'fit')).toEqual([[1], [2]])
})

test('home sheets are numbered pictures, two pages wide for a booklet', async () => {
  const request = { ...requestFor(colored(4), folder), layout: 'booklet' as const }
  const { paths } = done(await exportHomeSheets(request))
  expect(readdirSync(paths[0]!).toSorted()).toEqual(['sheet-1.jpg', 'sheet-2.jpg'])
  const { width, height } = await sharp(join(paths[0]!, 'sheet-1.jpg')).metadata()
  expect(width / height).toBeCloseTo((2 * trimWidth) / trimHeight, 2)
})

test('print colors keep white and gray and dull what ink cannot show', async () => {
  const table = await printColors(parts)
  const seen = (color: [number, number, number]) => printedColor(table, color).map(Math.round)
  expect(seen([255, 255, 255])).toEqual([255, 255, 255])
  for (const part of seen([128, 128, 128])) expect(Math.abs(part - 128)).toBeLessThan(6)
  const [r = 0, g = 0] = seen([0, 255, 0])
  expect(r).toBeGreaterThan(60)
  expect(g).toBeLessThan(210)
})
