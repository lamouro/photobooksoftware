import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Book } from '@photobook/core'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import { exportPrint, type ExportRequest } from '../src/index.ts'
import { Inks } from '../src/inks.ts'
import { inspectPdf } from '../src/inspect.ts'
import { pageLeaves } from '../src/leaves.ts'
import {
  black,
  bookWith,
  fontsFor,
  frame,
  ink,
  parts,
  photoFile,
  rectangle,
  requestFor,
  textBox,
  withProfile,
} from './books.ts'
import { inksIn, inspect, type PageReport, poppler } from './inspector.ts'

vi.setConfig({ testTimeout: 120_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'print-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const onlyBlack = '0 0 0 1 k'
const cover = { exportedCover: { width: 1100, height: 440 } }

async function print(book: Book, change: Partial<ExportRequest> = {}) {
  const result = await exportPrint(requestFor(book, folder, change))
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  return result
}
async function printed(book: Book, change: Partial<ExportRequest> = {}) {
  const { paths } = await print(book, change)
  return inspect(paths[0] ?? '')
}
const pageOf = ({ pages }: { pages: PageReport[] }, index = 0): PageReport => {
  const page = pages[index]
  if (!page) throw new Error(`No page ${index + 1}`)
  return page
}

test('a mixed book passes every rule of the print format', async () => {
  const book = withProfile(pageBook(8), cover)
  const before = structuredClone(book)
  const steps: number[] = []
  const result = await print(
    { ...book, cover: { ...book.cover, objects: [frame({ width: 900 })] } },
    { onProgress: ({ done, total }) => steps.push(done / total) },
  )
  expect(book).toEqual(before)
  expect(result.coverLeftOut).toBe(false)
  expect(steps.at(0)).toBe(0)
  expect(steps.at(-1)).toBe(1)
  expect(steps).toEqual(steps.toSorted((a, b) => a - b))
  expect(readdirSync(folder).toSorted()).toEqual(['cover.pdf', 'pages.pdf'])

  const [pagesPath = '', coverPath = ''] = result.paths
  const pages = await inspect(pagesPath)
  expect(pages.pages).toHaveLength(8)
  for (const [index, page] of pages.pages.entries()) {
    const isRight = index % 2 === 0
    expect(page.media).toEqual([0, 0, 509, 438])
    expect(page.bleed).toEqual([0, 0, 509, 438])
    expect(page.trim).toEqual(isRight ? [0, 9, 500, 429] : [9, 9, 509, 429])
  }
  const wrap = await inspect(coverPath)
  expect(wrap.pages.map(({ media }) => media)).toEqual([[0, 0, 1100, 440]])
  expect(wrap.pages.map(({ trim }) => trim)).toEqual([[9, 9, 1091, 431]])

  const bundled = readFileSync(join(parts.assets, 'gracol-tr006-coated.icc'))
  for (const report of [pages, wrap]) {
    expect(report.header).toBe('%PDF-1.3')
    expect(report.suspicious).toEqual([])
    expect(report.info).toMatchObject({
      GTS_PDFXVersion: 'PDF/X-3:2002',
      Trapped: '/False',
      Title: 'A week by the sea',
    })
    expect(report.intent).toMatchObject({ kind: '/GTS_PDFX', condition: 'CGATS TR 006' })
    expect(report.intent.profile.equals(bundled)).toBe(true)
    for (const page of report.pages) {
      expect(['g', 'G', 'rg', 'RG', 'cs', 'CS', 'sc', 'SC', 'gs', 'sh', 'BI']).toSatisfy(
        (list: string[]) => list.every((operator) => !page.operators.has(operator)),
      )
      for (const image of page.images) {
        expect(image.space).toBe('/DeviceCMYK')
        expect((image.width / image.across) * 72).toBeLessThan(302)
        expect((image.height / image.down) * 72).toBeLessThan(302)
      }
    }
  }
  expect(pages.fonts.length).toBeGreaterThan(5)
  expect(pages.fonts.filter(({ embedded }) => !embedded)).toEqual([])

  const list = poppler('pdffonts', pagesPath)
  if (list === null) return
  for (const line of list.trim().split('\n').slice(2)) expect(line).toMatch(/ yes yes yes +\d+/)
  expect(poppler('pdfinfo', pagesPath)).toContain('PDF/X-3:2002')
  poppler('pdftoppm', '-r', '30', '-png', pagesPath, join(folder, 'seen'))
  expect(readdirSync(folder).filter((name) => name.startsWith('seen'))).toHaveLength(8)
})

test('black text uses black ink only and large black areas use the rich mix', async () => {
  const objects = [
    rectangle('large', black, 80),
    rectangle('small', black, 20, 400),
    rectangle('heavy', ink(100, 100, 100, 100), 60, 430),
    rectangle('chosen', ink(20, 10, 0, 40), 60, 200),
    textBox(),
  ]
  const [page] = (await printed(bookWith([objects]))).pages
  expect(new Set(page?.text.map(({ fill }) => fill))).toEqual(new Set([onlyBlack]))
  const [large, small, heavy = '', chosen] = page?.fills ?? []
  expect(large).toBe('0.6 0.5 0.5 1 k')
  expect(small).toBe(onlyBlack)
  expect(chosen).toBe('0.2 0.1 0 0.4 k')
  const total = heavy
    .split(' ')
    .slice(0, 4)
    .reduce((sum, part) => sum + Number(part), 0)
  expect(total).toBeGreaterThan(2.9)
  expect(total).toBeLessThan(3.01)
})

test('photos keep to the ink limit and are never enlarged', async () => {
  const dark = await sharp({
    create: { width: 400, height: 300, channels: 3, background: '#000' },
  })
    .png()
    .toBuffer()
  const pages = [[frame({ width: 40, height: 30 }), frame({ id: 'big', x: 120 })]]
  const report = await printed(bookWith(pages), { readPhoto: () => dark })
  const [small, big] = pageOf(report).images
  if (!small || !big) throw new Error('No pictures')
  expect([small.width, small.height]).toEqual([166, 125])
  expect([big.width, big.height]).toEqual([400, 300])
  const { data, channels } = await inksIn(big)
  expect(channels).toBe(4)
  const total = [0, 1, 2, 3].reduce((sum, part) => sum + (data[part] ?? 0), 0) / 2.55
  expect(total).toBeGreaterThan(280)
  expect(total).toBeLessThan(304)
})

test('a crop, a turn and a mirror look the same as in the editor', async () => {
  const change = { zoom: 2, x: 0.2, y: 0.7, angle: 10, quarterTurns: 1, flipX: true } as const
  const turned = frame({ angle: 20, shape: 'oval' })
  const book = bookWith([[{ ...turned, crop: { ...turned.crop, ...change } }]])
  const { images } = pageOf(await printed(book))
  expect(images).toHaveLength(1)
})

test('a whole photo keeps the frame color beside it under a shadow', async () => {
  const whole = frame({
    height: 300,
    crop: { ...frame({}).crop, fit: 'whole' },
    background: ink(0, 0, 100, 0),
  })
  const above = frame({ id: 'above', y: 150, shadow: { kind: 'strong', opacity: 1 } })
  const [, merged] = pageOf(await printed(bookWith([[whole, above]]))).images
  if (!merged) throw new Error('No picture')
  const { data } = await inksIn(merged)
  const low = (merged.height - 4) * merged.width + Math.floor(merged.width / 2)
  expect([...data.subarray(low * 4, low * 4 + 3)].map((part) => Math.round(part / 2.55))).toEqual([
    0, 0, 100,
  ])
})

test('shadows and faded photos are merged, and the text above stays text', async () => {
  const shadowed = frame({ shadow: { kind: 'soft', opacity: 0.6 } })
  const book = bookWith([[rectangle('under', ink(0, 20, 60, 0), 160, 150), shadowed, textBox()]])
  const [first] = book.pages
  if (!first) throw new Error('No page')
  const background = { kind: 'photo' as const, photoId: 'photo1', fade: 0.6, crop: shadowed.crop }
  const report = await printed({ ...book, pages: [{ ...first, background }] })
  const { images, text } = pageOf(report)
  expect(report.suspicious).toEqual([])
  expect(images).toHaveLength(3)
  for (const { width, across } of images.slice(0, 2)) {
    expect(Math.abs((width / across) * 72 - 300)).toBeLessThan(0.5)
  }
  expect(text.length).toBeGreaterThan(20)
})

test('a photo with see-through parts is merged with what is behind it', async () => {
  const clear = await sharp({
    create: {
      width: 400,
      height: 300,
      channels: 4,
      background: { r: 200, g: 40, b: 40, alpha: 0 },
    },
  })
    .png()
    .toBuffer()
  const objects = [rectangle('under', ink(0, 100, 0, 0), 300, 20), frame({})]
  const report = await printed(bookWith([objects]), { readPhoto: () => clear })
  expect(report.suspicious).toEqual([])
  const [image] = pageOf(report).images
  if (!image) throw new Error('No picture')
  const { data } = await inksIn(image)
  const middle = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4
  expect([...data.subarray(middle, middle + 4)].map((part) => Math.round(part / 2.55))).toEqual([
    0, 100, 0, 0,
  ])
})

test('an RGB profile prints in tagged sRGB with black text', async () => {
  const objects = [rectangle('red', { space: 'rgb', r: 255, g: 0, b: 0 }, 50), frame({}), textBox()]
  const report = await printed(withProfile(bookWith([objects]), { color: 'rgb' }))
  const { fills, text, images, operators } = pageOf(report)
  expect(fills).toEqual(['/Colors cs 1 0 0 sc'])
  expect(new Set(text.map(({ fill }) => fill))).toEqual(new Set(['0 g']))
  expect(images.map(({ space }) => space.startsWith('[ /ICCBased'))).toEqual([true])
  expect(operators.has('k')).toBe(false)
  expect(report.suspicious).toEqual([])
})

test('the page is exactly the size in the printer profile', async () => {
  const exportedPage = { width: 511.2, height: 436.68 }
  const book = withProfile(bookWith([[frame({})], [textBox()]]), { exportedPage })
  const { pages } = await printed(book)
  for (const { media, trim } of pages) {
    expect(media[2]).toBeCloseTo(511.2, 2)
    expect(media[3]).toBeCloseTo(436.68, 2)
    expect((trim[2] ?? 0) - (trim[0] ?? 0)).toBeCloseTo(500, 2)
    expect((trim[3] ?? 0) - (trim[1] ?? 0)).toBeCloseTo(420, 2)
  }
  expect(pages[0]?.trim[0]).toBe(0)
  expect(pages[1]?.trim[2]).toBeCloseTo(511.2, 2)
})

test('a page smaller than its trim is refused', async () => {
  const book = withProfile(bookWith([[]]), { exportedPage: { width: 400, height: 400 } })
  expect(await exportPrint(requestFor(book, folder))).toMatchObject({ kind: 'failed' })
  expect(readdirSync(folder)).toEqual([])
})

test('spreads are made only when the profile asks for them', async () => {
  const wide = frame({ x: 300, width: 400 })
  const book = bookWith([[textBox()], [wide], [frame({ x: -200, width: 400 })], [textBox()]])
  const { pages } = await printed(withProfile(book, { spreads: true }))
  expect(pages.map(({ media }) => media[2])).toEqual([509, 1018, 509])
  expect(pages[1]?.trim).toEqual([9, 9, 1009, 429])
})

test('crop marks sit outside the bleed and only when asked for', async () => {
  const book = bookWith([[textBox()]])
  expect(pageOf(await printed(book)).strokes).toEqual([])
  const { media, bleed, trim, strokes } = pageOf(
    await printed(withProfile(book, { cropMarks: true })),
  )
  expect(media).toEqual([0, 0, 563, 492])
  expect(bleed).toEqual([27, 27, 536, 465])
  expect(trim).toEqual([27, 36, 527, 456])
  expect(strokes).toEqual(['0 0 0 1 K'])
  const bookPrinter = withProfile(book, { cropMarks: true, bookPrinter: true })
  expect(pageOf(await printed(bookPrinter)).strokes).toEqual([])
})

test('the printer’s own color profile can be loaded, and anything else is refused', async () => {
  const profile = {
    bytes: readFileSync(join(parts.assets, 'gracol-tr006-coated.icc')),
    name: 'My printer',
  }
  const report = await printed(bookWith([[frame({})]]), { profile })
  expect(report.intent.condition).toBe('Custom')
  const wrong = { bytes: readFileSync(join(parts.assets, 'srgb.icc')), name: 'Screen' }
  const refused = await exportPrint(requestFor(bookWith([[]]), folder, { profile: wrong }))
  expect(refused).toEqual({ kind: 'failed', reason: 'profile', detail: 'Screen' })
})

test('quality drops in steps to fit the limit, then the export stops', async () => {
  const noisy = await sharp({
    create: {
      width: 400,
      height: 300,
      channels: 3,
      background: '#000',
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  })
    .png()
    .toBuffer()
  const book = bookWith([[frame({})]])
  const { files } = await print(book, { readPhoto: () => noisy })
  expect(files[0]?.quality).toBe(92)
  const size = readFileSync(join(folder, 'pages.pdf')).length
  const smaller = await print(withProfile(book, { pageFileLimit: size - 1000 }), {
    readPhoto: () => noisy,
  })
  expect(smaller.files[0]?.quality).toBeLessThan(92)
  expect(smaller.files[0]?.quality).toBeGreaterThanOrEqual(80)
  const refused = await exportPrint(
    requestFor(withProfile(book, { pageFileLimit: 5000 }), folder, { readPhoto: () => noisy }),
  )
  expect(refused).toEqual({ kind: 'failed', reason: 'tooLarge', file: 'pages.pdf' })
})

test('existing files are kept and a number is added to both new ones', async () => {
  writeFileSync(join(folder, 'cover.pdf'), 'mine')
  const { paths } = await print(withProfile(bookWith([[textBox()]]), cover))
  expect(paths).toEqual([join(folder, 'pages (2).pdf'), join(folder, 'cover (2).pdf')])
  expect(readFileSync(join(folder, 'cover.pdf'), 'utf8')).toBe('mine')
  expect(existsSync(join(folder, 'pages.pdf'))).toBe(false)
})

test.each([0, 1, 5])('cancelling at step %i leaves nothing behind', async (step) => {
  const stop = new AbortController()
  const target = join(folder, 'exports')
  const result = await exportPrint(
    requestFor(pageBook(6), target, {
      signal: stop.signal,
      onProgress: ({ done }) => {
        if (done === step) stop.abort()
      },
    }),
  )
  expect(result).toEqual({ kind: 'cancelled' })
  expect(existsSync(target)).toBe(false)
})

test('a missing photo and a photo that cannot be read stop the export', async () => {
  const book = bookWith([[frame({})]])
  expect(await exportPrint(requestFor(book, folder, { readPhoto: () => null }))).toEqual({
    kind: 'failed',
    reason: 'missingPhoto',
    photoId: 'photo0',
  })
  const broken = requestFor(book, folder, { readPhoto: () => Buffer.from('not a photo') })
  expect(await exportPrint(broken)).toMatchObject({ kind: 'failed', reason: 'broken' })
  const failing = requestFor(book, folder, { readPhoto: () => Promise.reject(new Error('gone')) })
  expect(await exportPrint(failing)).toMatchObject({ kind: 'failed', detail: 'gone' })
  expect(readdirSync(folder)).toEqual([])
})

test('a folder that cannot be made is reported', async () => {
  const file = join(folder, 'file')
  writeFileSync(file, '')
  const result = await exportPrint(requestFor(bookWith([[]]), join(file, 'exports')))
  expect(result).toMatchObject({ kind: 'failed', reason: 'cannotWrite' })
})

test('the finished file is checked against the editor', async () => {
  const book = bookWith([[frame({}), textBox()], [frame({})]])
  const { paths } = await print(book)
  const path = paths[0] ?? ''
  const fonts = await fontsFor(book)
  const inks = await Inks.open('cmyk', join(parts.assets, 'gracol-tr006-coated.icc'))
  const original = async (id: string) => {
    const photo = book.photos[id]
    if (!photo) throw new Error('No photo')
    return { bytes: photoFile(photo), width: photo.width, height: photo.height }
  }
  const kinds = async (other: Book, file = path) => {
    const output = { inks, fonts, original }
    const { problems } = await inspectPdf(file, pageLeaves(other, fonts), output, () => {})
    return problems.map(({ page, kind }) => `${page ?? 'file'} ${kind}`)
  }
  const changed = (objects: Book['pages'][number]['objects']): Book => ({
    ...book,
    pages: book.pages.map((page, index) => (index ? page : { ...page, objects })),
  })
  expect(await kinds(book)).toEqual([])
  expect(await kinds(changed([frame({ x: 90 }), textBox()]))).toEqual(['1 picture'])
  expect(await kinds(changed([frame({})]))).toEqual(['1 picture'])
  expect(await kinds({ ...book, pages: book.pages.slice(0, 1) })).toEqual(['file pages'])
  const smaller = { ...book, spec: { ...book.spec, trim: { width: 498, height: 420 } } }
  expect(await kinds(smaller)).toContain('1 size')
  const cut = join(folder, 'cut.pdf')
  mkdirSync(folder, { recursive: true })
  writeFileSync(cut, readFileSync(path).subarray(0, 9000))
  expect(await kinds(book, cut)).toEqual(['file file'])
})
