import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, type Book, drawBarcode, readIsbn, startingStyles } from '@photobook/core'
import { resizeBook } from '@photobook/layouts'
import { checkBook, describeBook } from '@photobook/render/check'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import { exportPictures, exportPrint } from '../src/index.ts'
import { bookWith, fontsFor, ink, rectangle, requestFor, withProfile } from './books.ts'
import { PdfFile, readCommands } from '../src/read-pdf.ts'

vi.setConfig({ testTimeout: 120_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'barcodes-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

await prepareZXingModule({
  overrides: {
    wasmBinary: new Uint8Array(
      await readFile(new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm'))),
    ).buffer,
  },
  fireImmediately: true,
})

function withBarcode(text: string, change: Partial<Book['spec']> = {}): Book {
  const empty = bookWith([[]])
  const book = {
    ...empty,
    spec: { ...empty.spec, ...change },
    styles: Object.fromEntries(startingStyles().map((style) => [style.id, style])),
    stories: {},
    cover: {
      ...empty.cover,
      objects: [rectangle('behind', ink(80, 40, 10, 20), 2000, -20)],
    },
  }
  const isbn = readIsbn(text)
  if (typeof isbn === 'string') throw new Error(isbn)
  return applyCommands(book, drawBarcode(book, isbn))
}

test.each<[written: string, digits: string, density: number]>([
  ['978-3-16-148410-0', '9783161484100', 300],
  ['978-0-306-40615-7', '9780306406157', 200],
  ['0-8044-2957-X', '9780804429573', 300],
  ['979-10-90636-07-1', '9791090636071', 300],
  ...Array.from({ length: 10 }, (_, digit): [string, string, number] => {
    const start = `978${String((digit * 111_111_111 + 12_345) % 1e9).padStart(9, '0')}`
    const sum = Array.from(start).reduce(
      (all, each, at) => all + Number(each) * (at % 2 ? 3 : 1),
      0,
    )
    const whole = `${start}${(10 - (sum % 10)) % 10}`
    return [whole, whole, 300]
  }),
])('a scanner reads %s back as %s', async (written, digits, density) => {
  expect(await scanned(withBarcode(written), density)).toEqual([digits])
})

test('a scanner reads the barcode after the book is made smaller', async () => {
  const book = withBarcode('978-3-16-148410-0', { size: 'trade-8x10' })
  const resized = resizeBook(book, { size: 'trade-5x8', cover: 'softcover', paper: 'standard' }, [])
  if ('problem' in resized) throw new Error(resized.problem)
  expect(await scanned(applyCommands(book, resized.commands), 300)).toEqual(['9783161484100'])
})

async function scanned(book: Book, density: number): Promise<string[]> {
  const result = await exportPictures({
    ...requestFor(book, folder),
    format: 'png',
    spreads: false,
    density,
  })
  if (result.kind !== 'done') throw new Error(result.kind)
  const picture = await sharp(join(result.paths[0] ?? '', 'Cover.png'))
    .png()
    .toBuffer()
  const found = await readBarcodes(new Uint8Array(picture), {
    formats: ['EAN13'],
    maxNumberOfSymbols: 1,
  })
  return found.map(({ text }) => text)
}

test('the bars print in black ink alone', async () => {
  const book = withProfile(withBarcode('978-3-16-148410-0'), {
    exportedCover: { width: 1100, height: 438 },
  })
  const result = await exportPrint(requestFor(book, folder))
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  const file = new PdfFile(result.paths[1] ?? '')
  const { Pages } = file.entries(file.trailer.Root)
  const [page] = file.list(file.entries(Pages).Kids)
  const inks = [...readCommands(file.stream(file.entries(page).Contents))]
    .filter(({ command }) => command === 'k')
    .map(({ values }) => values.map(Number).join(' '))
  file.close()
  expect(new Set(inks)).toEqual(new Set(['0.8 0.4 0.1 0.2', '0 0 0 0', '0 0 0 1']))
})

test('the book check leaves a barcode on a hardcover alone', async () => {
  const book = withBarcode('978-3-16-148410-0', { cover: 'hardcover' })
  const fonts = await fontsFor(book)
  const found = checkBook({ book, drawings: describeBook(book, fonts), fonts })
  expect(found.filter(({ check }) => check === 'CHK-9')).toEqual([])
})
