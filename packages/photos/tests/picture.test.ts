import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { expect, test, vi } from 'vitest'
import { openPicture, photoKind } from '../src/picture.ts'
import { largestJpeg } from '../src/raw.ts'
import { bitmap, box, drawing, movie, pdf, rawFile } from './files.ts'
import { expectSame, pixelsOf } from './pixels.ts'
import { drawScene } from './scene.ts'

vi.setConfig({ testTimeout: 60_000 })

const samples = join(import.meta.dirname, '../samples')
const width = 90
const height = 61
const scene = Uint8Array.from(drawScene(width, height, 255).pixels)
const drawn = sharp(scene, { raw: { width, height, channels: 3 } })
const want = { width, height, data: scene }
const open = async (bytes: Buffer) => pixelsOf(await openPicture(bytes))

test.each([
  ['jpeg', () => drawn.clone().jpeg({ quality: 98, chromaSubsampling: '4:4:4' }), 8, 2],
  ['png', () => drawn.clone().png(), 0, 0],
  ['webp', () => drawn.clone().webp({ lossless: true }), 0, 0],
  ['gif', () => drawn.clone().gif({ dither: 0 }), 40, 8],
  ['avif', () => drawn.clone().avif({ quality: 95, chromaSubsampling: '4:4:4' }), 8, 2],
  ['tiff', () => drawn.clone().tiff({ compression: 'lzw' }), 0, 0],
  ['tiff', () => drawn.clone().tiff({ bigtiff: true, compression: 'lzw' }), 0, 0],
  ['tiff', () => drawn.clone().toColourspace('rgb16').tiff({ compression: 'lzw' }), 1, 1],
  ['tiff', () => drawn.clone().withIccProfile('cmyk').toColourspace('cmyk').tiff(), 80, 8],
  ['jpeg', () => drawn.clone().withIccProfile('cmyk').toColourspace('cmyk').jpeg(), 80, 8],
])('%s is told by its content and opens', async (kind, make, most, average) => {
  const bytes = await make().toBuffer()
  expect(photoKind(bytes)).toBe(kind)
  expectSame(await open(bytes), want, most, average)
})

test('gray pictures open', async () => {
  const bytes = await drawn.clone().greyscale().tiff().toBuffer()
  const gray = await open(bytes)
  expect(gray.data[0]).toBe(gray.data[1])
  expect(gray.data).toHaveLength(scene.length)
})

test('only the first page or frame is used', async () => {
  const red = { create: { width: 20, height: 10, channels: 3, background: '#f00' } } as const
  const blue = { create: { width: 20, height: 10, channels: 3, background: '#00f' } } as const
  const pages = [await sharp(red).png().toBuffer(), await sharp(blue).png().toBuffer()]
  for (const format of ['gif', 'tiff'] as const) {
    const bytes = await sharp(pages, { join: { animated: true } })
      .toFormat(format)
      .toBuffer()
    const { height: rows, data } = await open(bytes)
    expect(rows).toBe(10)
    expect([...data.subarray(0, 3)]).toEqual([254, 0, 0].map((value) => expect.closeTo(value, -1)))
  }
})

const steps = (x: number, y: number): [number, number, number] => [
  (x % 4) * 85,
  (y % 4) * 85,
  ((x + y) % 2) * 255,
]
const two = (x: number, y: number): [number, number, number] =>
  (x + y) % 3 ? [250, 240, 10] : [10, 20, 200]
const four = (x: number, y: number): [number, number, number] => [(x % 4) * 80, (y % 4) * 80, 40]

test.each([
  ['1-bit', two, { depth: 1 }],
  ['4-bit', four, { depth: 4 }],
  ['8-bit', steps, { depth: 8 }],
  ['15-bit', steps, { depth: 16 }],
  ['16-bit', steps, { depth: 16, masks: [0xf800, 0x7e0, 0x1f] }],
  ['24-bit', steps, { depth: 24 }],
  ['24-bit from the top', steps, { depth: 24, topDown: true }],
  ['32-bit', steps, { depth: 32 }],
] as const)('a %s BMP opens', async (_name, color, form) => {
  const bytes = bitmap(37, 23, color, form)
  const data = Uint8Array.from({ length: 37 * 23 * 3 }, (_, index) => {
    const pixel = Math.floor(index / 3)
    return color(pixel % 37, Math.floor(pixel / 37))[index % 3] ?? 0
  })
  expect(photoKind(bytes)).toBe('bmp')
  expectSame(await open(bytes), { width: 37, height: 23, data }, 5, 3)
})

test('a camera raw file opens from its largest JPG, turned upright', async () => {
  const small = await drawn.clone().resize(45, 30).jpeg().toBuffer()
  const large = await drawn.clone().jpeg({ quality: 98, chromaSubsampling: '4:4:4' }).toBuffer()
  const bytes = rawFile(Buffer.concat([small, Buffer.alloc(99, 0xff), large, small]), 6)
  expect(photoKind(bytes)).toBe('raw')
  const turned = await pixelsOf(drawn.clone().rotate(90))
  expectSame(await open(bytes), turned, 8, 2)
  expect(photoKind(rawFile(large, 6, false))).toBe('tiff')
})

test.each([1, 2, 3, 4, 5, 6, 7, 8])('a raw file with orientation %i is upright', async (turn) => {
  const jpeg = await drawn.clone().jpeg({ quality: 98, chromaSubsampling: '4:4:4' }).toBuffer()
  const tagged = await sharp(jpeg).withMetadata({ orientation: turn }).png().toBuffer()
  const upright = await pixelsOf(sharp(tagged).autoOrient())
  expectSame(await open(rawFile(jpeg, turn)), upright, 8, 2)
})

test('a raw file made of picture starts is searched in one pass', () => {
  const starts = 200_000
  const body = Buffer.alloc(starts * 10)
  for (let n = 0; n < starts; n++) {
    body.write('ffd8ffe1', n * 6, 'hex')
    body.writeUInt16BE(Math.min(65532, (starts - n) * 6 - 4), n * 6 + 4)
    body.write('ffe10002', starts * 6 + n * 4, 'hex')
  }
  const tries = [1, 2, 3].map(() => {
    const from = performance.now()
    largestJpeg(body)
    return performance.now() - from
  })
  expect(Math.min(...tries)).toBeLessThan(2000)
})

test('an HDR AVIF gets the same colors as the same picture in HEIC', async () => {
  const [avif, heic] = await Promise.all(
    ['hdr.avif', 'hdr.heic'].map((name) => open(readFileSync(join(samples, name)))),
  )
  if (!avif || !heic) throw new Error('No sample')
  expectSame(avif, heic, 3, 2)
})

function packedBitmap(depth: 4 | 8, rows: number[]): Buffer {
  const bytes = bitmap(6, 3, four, { depth })
  const header = Buffer.from(bytes.subarray(0, 54 + (4 << depth)))
  header.writeUInt32LE(depth === 8 ? 1 : 2, 30)
  for (let entry = 0; entry < 4; entry++) header.set([0, 0, entry * 80, 0], 54 + entry * 4)
  return Buffer.concat([header, Buffer.from(rows)])
}

test.each([
  ['8-bit', 8, [3, 1, 3, 2, 0, 0, 0, 5, 1, 2, 3, 2, 1, 0, 0, 0, 0, 2, 4, 0, 2, 3, 0, 1]],
  [
    '4-bit',
    4,
    [3, 0x11, 3, 0x22, 0, 0, 0, 5, 0x12, 0x32, 0x10, 0, 0, 0, 0, 2, 4, 0, 2, 0x33, 0, 1],
  ],
] as const)('a run-length %s BMP opens', async (_name, depth, rows) => {
  const { data } = await open(packedBitmap(depth, [...rows]))
  const reds = Array.from({ length: 18 }, (_, pixel) => (data[pixel * 3] ?? 0) / 80)
  expect(reds).toEqual([0, 0, 0, 0, 3, 3, 1, 2, 3, 2, 1, 0, 1, 1, 1, 2, 2, 2])
  await expect(open(packedBitmap(depth, rows.slice(0, 8)))).rejects.toThrow()
})

test('a CR3 file opens and is not taken for a video', async () => {
  const large = await drawn.clone().jpeg({ quality: 98, chromaSubsampling: '4:4:4' }).toBuffer()
  const settings = rawFile(Buffer.alloc(0), 8)
  const bytes = Buffer.concat([
    box('ftyp', Buffer.from('crx \0\0\0\u0001crx isom', 'latin1')),
    box('moov', box('uuid', Buffer.alloc(16, 1), box('CMT1', settings))),
    box('mdat', Buffer.alloc(100, 3), large),
  ])
  expect(photoKind(bytes)).toBe('raw')
  expectSame(await open(bytes), await pixelsOf(drawn.clone().rotate(270)), 8, 2)
})

const transport = Buffer.alloc(1000)
for (const at of [0, 188, 376]) transport[at] = 0x47

test.each([
  ['a QuickTime video', movie, 'video'],
  ['an old QuickTime video', box('moov', Buffer.alloc(50)), 'video'],
  ['an MP4 video', box('ftyp', Buffer.from('isom\0\0\0\0isommp42', 'latin1')), 'video'],
  ['an AVI video', Buffer.from('RIFF\u0001\u0002\u0003\u0004AVI LIST', 'latin1'), 'video'],
  ['a camcorder video', transport, 'video'],
  ['a PDF', pdf, 'document'],
  ['an SVG', drawing, 'document'],
  ['a text file', Buffer.from('BMW and GIF are only words here'), undefined],
  ['a web page', Buffer.from('<!doctype html><p>hello</p>'), undefined],
  ['nothing', Buffer.alloc(0), undefined],
])('%s is not a photo', async (_name, bytes, kind) => {
  expect(photoKind(bytes)).toBe(kind)
  await expect(openPicture(bytes)).rejects.toThrow('not a photo')
})
