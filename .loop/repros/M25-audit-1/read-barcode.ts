import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, type Book, type CoverType, createBook, drawBarcode, includedProfiles, makeSpec, readIsbn, type SizeId } from '@photobook/core'
import sharp from 'sharp'
import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader'
import { exportPictures } from '../../../packages/export/src/index.ts'
import { requestFor } from '../../../packages/export/tests/books.ts'

export function withBarcode(size: SizeId, cover: CoverType, number = '978-3-16-148410-0'): Book {
  const book = createBook(makeSpec({ size, cover, paper: 'standard', profile: includedProfiles[0]! }))
  const isbn = readIsbn(number)
  if (typeof isbn === 'string') throw new Error(isbn)
  return applyCommands(book, drawBarcode(book, isbn))
}
export async function coverPicture(book: Book): Promise<Buffer> {
  const folder = mkdtempSync(join(tmpdir(), 'barcode-'))
  try {
    const made = await exportPictures({ ...requestFor(book, folder), format: 'png', spreads: false, density: 300 })
    if (made.kind !== 'done') throw new Error(made.kind)
    return await sharp(join(made.paths[0]!, 'Cover.png')).png().toBuffer()
  } finally {
    rmSync(folder, { recursive: true })
  }
}
export async function scan(picture: Buffer, options: ReaderOptions) {
  await prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(await readFile(new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm')))).buffer },
    fireImmediately: true,
  })
  const found = await readBarcodes(new Uint8Array(picture), options)
  return found.map(({ text, format, position }) => ({ text, format, position }))
}
