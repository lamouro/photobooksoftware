import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Book, pageSheet, plainLook, type Tones } from '@photobook/core'
import { applyLook, describePage, type PhotoItem } from '@photobook/render'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { samplePixels } from '../../../apps/desktop/tests/drawing/samples.ts'
import { exportForIllustrator, exportPictures, exportPrint } from '../src/index.ts'
import { preparePicture } from '../src/pictures.ts'
import { bookWith, fontsFor, frame, photoFile, requestFor } from './books.ts'

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'enhance-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const tones: Tones = { low: 25, high: 170, middle: 45, red: 1.1, blue: 0.9 }
const full = { ...plainLook, enhance: 1 }

function bookFor(enhance: number, zoom = 1): Book {
  const plain = frame({})
  const look = { ...plainLook, enhance }
  const book = bookWith([[{ ...plain, look, crop: { ...plain.crop, x: 0.2, zoom } }]])
  const photo = book.photos.photo0!
  const analysis = { sharpness: 1, brightness: 0.3, lookalike: '', faces: [], tones }
  return { ...book, photos: { ...book.photos, photo0: { ...photo, analysis } } }
}

const wanted = (book: Book) => {
  const pixels = samplePixels(book.photos.photo0!)
  applyLook(pixels, 3, { ...full, tones }, book.photos.photo0!.width)
  return pixels
}

test('a cropped part of a photo is enhanced just as the whole photo is on screen', async () => {
  const book = bookFor(1, 3)
  const photo = book.photos.photo0!
  const [page] = book.pages
  const { items } = describePage(book, page!, await fontsFor(book), pageSheet(book, page!))
  const item = items.find((each): each is PhotoItem => each.kind === 'photo')!
  expect(item.look).toEqual({ ...full, tones })
  const { width, height } = photo
  const picture = await preparePicture({ bytes: photoFile(photo), width, height }, item, 100_000)
  const part = await picture!.image.raw().toBuffer()
  const whole = wanted(book)
  const left = Math.round(picture!.part.x * width)
  const top = Math.round(picture!.part.y * height)
  expect(picture!.width).toBeLessThan(width)
  for (let y = 1; y < picture!.height - 1; y++) {
    const inner = (from: number) => [(from + 1) * 3, (from + picture!.width - 1) * 3] as const
    const row = whole.subarray(...inner((top + y) * width + left))
    expect(part.subarray(...inner(y * picture!.width)).equals(Buffer.from(row))).toBe(true)
  }
})

async function meanOf(file: string): Promise<number> {
  const { channels } = await sharp(await sharp(file).toColourspace('srgb').png().toBuffer()).stats()
  return channels.slice(0, 3).reduce((sum, { mean }) => sum + mean, 0) / 3
}

async function meansAt(enhance: number): Promise<{ page: number; link: number }> {
  const request = requestFor(bookFor(enhance), folder)
  const choices = { range: null, spreads: false, format: 'png', density: 72 } as const
  const pictures = await exportPictures({ ...request, ...choices })
  const script = await exportForIllustrator({ ...request, embedPhotos: false })
  const print = await exportPrint(request)
  if (pictures.kind !== 'done' || script.kind !== 'done') throw new Error('Not exported')
  expect(print.kind).toBe('done')
  const links = join(script.paths[0]!, 'photos')
  return {
    page: await meanOf(join(pictures.paths[0]!, 'Page 1.png')),
    link: await meanOf(join(links, readdirSync(links)[0]!)),
  }
}

test('pictures, the print file and the Illustrator folder all carry the strength', async () => {
  const [plain, enhanced] = [await meansAt(0), await meansAt(1)]
  expect(enhanced.page).toBeGreaterThan(plain.page + 2)
  expect(enhanced.link).toBeGreaterThan(plain.link + 10)
}, 120_000)
