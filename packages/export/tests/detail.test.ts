import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { exportPrint } from '../src/index.ts'
import { bookWith, frame, requestFor } from './books.ts'

vi.setConfig({ testTimeout: 120_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'detail-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const colors = [
  [20, 30, 160],
  [250, 240, 60],
  [10, 90, 20],
  [255, 255, 255],
  [0, 0, 0],
] as const

function speckled(width: number, height: number): Promise<Buffer> {
  let seed = 7
  const pixels = Buffer.alloc(width * height * 3)
  for (let at = 0; at < pixels.length; at += 3) {
    seed = (seed * 48271) % 2147483647
    pixels.set(colors[seed % colors.length] ?? colors[0], at)
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer()
}

test('a photo full of fine, strong detail passes the inspection of the finished file', async () => {
  const book = bookWith([
    [frame({ width: 288, height: 216, crop: { ...frame({}).crop, zoom: 1.5 } })],
    [frame({ width: 288, height: 216 })],
    [frame({ width: 288, height: 216, angle: 12 })],
  ])
  const photo = book.photos.photo0
  if (!photo) throw new Error('No photo')
  const file = await speckled(1200, 900)
  const result = await exportPrint(
    requestFor({ ...book, photos: { photo0: { ...photo, width: 1200, height: 900 } } }, folder, {
      readPhoto: (_, kind) =>
        kind === 'original' ? file : sharp(file).resize(600).jpeg({ quality: 85 }).toBuffer(),
    }),
  )
  expect(result).toMatchObject({ kind: 'done' })
})
