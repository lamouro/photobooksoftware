import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { type BookSpec, includedProfiles, makeSpec } from '@photobook/core'
import {
  cmyk,
  degrees,
  PDFDocument,
  type PDFImage,
  PDFName,
  PDFNumber,
  type PDFPage,
  rgb,
  StandardFonts,
} from 'pdf-lib'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'
import { checkPdfFile, exportPrint, type PdfFinding, type PdfPart } from '../src/index.ts'
import { bookWith, frame, parts, requestFor, textBox } from './books.ts'

vi.setConfig({ testTimeout: 300_000 })

let folder = ''
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'pdfs-'))
})
afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))

const [blurb, , home] = includedProfiles
const printer = {
  ...blurb!,
  exportedCover: { width: 1180, height: 738 },
  spineWidth: 10,
  enteredFor: { pages: 20, paper: 'standard' as const },
}
const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: printer })
const [width, height] = [585, 738]
const black = cmyk(0, 0, 0, 1)

type Paint = (page: PDFPage, index: number, pdf: PDFDocument) => void
async function make(paint: Paint = () => {}, count = 20, size: [number, number] = [width, height]) {
  const pdf = await PDFDocument.create()
  for (let index = 0; index < count; index++) {
    const page = pdf.addPage(size)
    page.drawRectangle({ x: 0, y: 0, width: 200, height: 200, color: black })
    paint(page, index, pdf)
  }
  return pdf
}

let counter = 0
async function check(
  file: PDFDocument | Uint8Array | string,
  wanted: BookSpec = spec,
  part: PdfPart = 'pages',
) {
  const path = join(folder, `${++counter}.pdf`)
  writeFileSync(path, file instanceof PDFDocument ? await file.save() : file)
  return checkPdfFile(parts, { path, spec: wanted, part })
}

const picture = async (pdf: PDFDocument, pixels: number, alpha = false): Promise<PDFImage> => {
  const channels = alpha ? 4 : 3
  const background = { r: 90, g: 90, b: 200, ...(alpha && { alpha: 0.5 }) }
  const image = sharp({ create: { width: pixels, height: pixels, channels, background } })
  return alpha
    ? pdf.embedPng(await image.png().toBuffer())
    : pdf.embedJpg(await image.jpeg().toBuffer())
}

describe('a good file', () => {
  test('that this app made for the same printer has nothing wrong', async () => {
    const book = bookWith(
      Array.from({ length: 20 }, () => [textBox(), frame({ width: 60, height: 60 })]),
    )
    const wanted = { ...book, spec }
    const made = await exportPrint(requestFor(wanted, folder))
    if (made.kind !== 'done') throw new Error(made.kind)
    const [pages = '', cover = ''] = made.paths
    const report = await check(readFileSync(pages))
    expect(report).toMatchObject({
      pages: 20,
      sizes: [{ width, height, pages: 20 }],
      bleed: 9,
      colors: ['cmyk'],
      findings: [],
    })
    expect(report.fonts).toHaveLength(1)
    expect(await check(readFileSync(cover), spec, 'cover')).toMatchObject({ findings: [] })
  })

  test('from another app, with its parts packed away, has nothing wrong', async () => {
    const pdf = await make()
    expect(await check(await pdf.save({ useObjectStreams: true }))).toMatchObject({
      pages: 20,
      findings: [],
    })
    expect(await check(await pdf.save({ useObjectStreams: false }))).toMatchObject({ findings: [] })
  })

  test('may be turned, scaled, or 0.01 in off, and no more', async () => {
    const turned = await make((page) => page.setRotation(degrees(90)), 20, [height, width])
    expect((await check(turned)).findings).toEqual([])
    const scaled = await make(
      (page) => page.node.set(PDFName.of('UserUnit'), PDFNumber.of(2)),
      20,
      [width / 2, height / 2],
    )
    expect((await check(scaled)).findings).toEqual([])
    expect((await check(await make(undefined, 20, [width + 0.7, height]))).findings).toEqual([])
    expect((await check(await make(undefined, 20, [width + 0.8, height]))).findings).toMatchObject([
      { kind: 'size' },
    ])
  })
})

type Wrong = [name: string, file: () => Promise<PDFDocument | Uint8Array | string>, PdfFinding[]]
const all = Array.from({ length: 20 }, (_, index) => index + 1)
const wrong: Wrong[] = [
  [
    'a page of another size',
    () => make((page, index) => index === 4 && page.setSize(612, 792)),
    [{ kind: 'size', pages: [5], found: { width: 612, height: 792 }, wanted: { width, height } }],
  ],
  [
    'no bleed',
    () => make(undefined, 20, [576, 720]),
    [
      {
        kind: 'noBleed',
        pages: all,
        found: { width: 576, height: 720 },
        wanted: { width, height },
      },
    ],
  ],
  ['too few pages', () => make(undefined, 18), [{ kind: 'tooFew', wanted: 20 }]],
  ['too many pages', () => make(undefined, 442), [{ kind: 'tooMany', wanted: 440 }]],
  ['an odd page count', () => make(undefined, 21), [{ kind: 'odd', wanted: 2 }]],
  [
    'a font that is not inside',
    async () => {
      const pdf = await make()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      pdf.getPage(2).drawText('Hello', { x: 50, y: 400, font, color: black })
      return pdf
    },
    [{ kind: 'fonts', pages: [3], names: ['Helvetica'] }],
  ],
  [
    'screen colors',
    () => make((page, index) => index === 1 && page.drawCircle({ size: 40, color: rgb(1, 0, 0) })),
    [{ kind: 'color', pages: [2] }],
  ],
  [
    'a photo with too few pixels',
    async () => {
      const pdf = await make()
      const image = await picture(pdf, 200)
      pdf.getPage(6).drawImage(image, { x: 0, y: 300, width: 144, height: 144 })
      return pdf
    },
    [
      { kind: 'resolution', pages: [7], density: 100 },
      { kind: 'color', pages: [7] },
    ],
  ],
  [
    'see-through parts',
    () => make((page) => page.drawSquare({ size: 50, color: black, opacity: 0.5 })),
    [{ kind: 'transparency', pages: all }],
  ],
  [
    'a form to fill in',
    async () => {
      const pdf = await make()
      const box = pdf.getForm().createCheckBox('yes')
      box.addToPage(pdf.getPage(0), { x: 50, y: 400, borderColor: black, textColor: black })
      return pdf
    },
    [{ kind: 'extras' }],
  ],
  [
    'an end that is cut off',
    async () => {
      const bytes = await (await make()).save({ useObjectStreams: false })
      return bytes.subarray(0, bytes.length - 700)
    },
    [{ kind: 'damaged' }],
  ],
  [
    'a password',
    async () => {
      const bytes = await (await make()).save({ useObjectStreams: false })
      const text = Buffer.from(bytes).toString('latin1')
      return Buffer.from(text.replace('trailer\n<<', 'trailer\n<<\n/Encrypt 999 0 R'), 'latin1')
    },
    [{ kind: 'locked' }],
  ],
  ['another kind of file', async () => 'Just some words', [{ kind: 'notPdf' }]],
  ['nothing in it', async () => '', [{ kind: 'notPdf' }]],
]

test.each(wrong)('finds %s', async (_name, file, findings) => {
  expect((await check(await file())).findings).toEqual(findings)
})

test('a cover is one page of the measured size', async () => {
  const pages = await make()
  expect((await check(pages, spec, 'cover')).findings).toEqual([
    { kind: 'tooMany', wanted: 1 },
    {
      kind: 'size',
      pages: all,
      found: { width, height },
      wanted: { width: 1180, height: 738 },
    },
  ])
  const unmeasured = { ...spec, profile: { ...printer, exportedCover: null } }
  expect((await check(await make(undefined, 1), unmeasured, 'cover')).findings).toEqual([
    { kind: 'notMeasured' },
  ])
})

test('a file over the limit of the printer is reported', async () => {
  const small = { ...spec, profile: { ...printer, pageFileLimit: 1000 } }
  expect((await check(await make(), small)).findings).toEqual([{ kind: 'fileSize' }])
})

test('a home printer takes screen colors and see-through parts', async () => {
  const wanted = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: home! })
  const pdf = await make(
    (page) => page.drawSquare({ size: 50, color: rgb(0, 1, 0), opacity: 0.5 }),
    20,
    [576, 720],
  )
  expect((await check(pdf, wanted)).findings).toEqual([])
})

const raw = (...objects: string[]) =>
  Buffer.from(
    `%PDF-1.4\n${objects.map((text, index) => `${index + 1} 0 obj\n${text}\nendobj\n`).join('')}trailer\n<</Root 1 0 R>>\n%%EOF`,
    'latin1',
  )
const stream = (data: Buffer | string, more = '') => {
  const packed = deflateSync(data).toString('latin1')
  return `<</Length ${packed.length}/Filter/FlateDecode${more}>>\nstream\n${packed}\nendstream`
}
const page = (more = '') =>
  `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]/Contents 4 0 R${more}>>`
const tree = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>']

test('pictures inside the page text are read too', async () => {
  const content = `q 72 0 0 72 0 0 cm\nBI /W 10 /H 10 /BPC 8 /CS /RGB ID ${'(<<%x'.repeat(60)}\nEI\nQ 0 0 0 1 k`
  const report = await check(raw(...tree, page(), stream(content)))
  expect(report).toMatchObject({ density: 10, colors: ['cmyk', 'rgb'] })
})

const bomb = Buffer.alloc(200 * 1024 ** 2, 32)
const nested = Array.from({ length: 12 }, (_, level) =>
  stream('/F Do '.repeat(20), `/Subtype/Form/Resources<</XObject<</F ${level + 6} 0 R>>>>`),
)
test.each([
  ['a part that unpacks to a huge size', () => raw(...tree, page(), stream(bomb)), 'tooComplex'],
  [
    'an object store that unpacks to a huge size',
    () => raw(stream(bomb, '/Type/ObjStm/N 1/First 4'), ...tree),
    'tooComplex',
  ],
  [
    'forms inside forms inside forms',
    () => raw(...tree, page('/Resources<</XObject<</F 5 0 R>>>>'), stream('/F Do'), ...nested),
    'tooComplex',
  ],
  [
    'a form that holds itself',
    () =>
      raw(
        ...tree,
        page('/Resources<</XObject<</F 5 0 R>>>>'),
        stream('/F Do'),
        stream('/F Do', '/Subtype/Form'),
      ),
    'tooComplex',
  ],
  [
    'pages that hold themselves',
    () => raw(tree[0]!, '<</Type/Pages/Kids[2 0 R 2 0 R 3 0 R]>>', page(), stream('')),
    'damaged',
  ],
  ['a value that points at itself', () => raw('<</Pages 2 0 R>>', '2 0 R'), 'notPdf'],
  ['endless comments', () => Buffer.from(`%PDF-1.4 1 0 obj ${'%'.repeat(5000)}}`), 'notPdf'],
  ['deep lists', () => raw('['.repeat(500_000)), 'notPdf'],
] as const)('%s is limited', async (_name, file, kind) => {
  const started = performance.now()
  const { findings } = await check(file())
  expect(findings).toContainEqual({ kind })
  expect(performance.now() - started).toBeLessThan(30_000)
})

test('a check that takes too long is stopped', async () => {
  const path = join(folder, 'slow.pdf')
  writeFileSync(path, await (await make()).save())
  const { findings } = await checkPdfFile(parts, { path, spec, part: 'pages' }, 1)
  expect(findings).toEqual([{ kind: 'tooComplex' }])
})

test('300 damaged copies are each answered', async () => {
  const good = Buffer.from(await (await make()).save({ useObjectStreams: false }))
  const { checkPdf } = await import('../src/check-pdf.ts')
  const path = join(folder, 'damaged.pdf')
  for (let seed = 1; seed <= 300; seed++) {
    const bytes = Buffer.from(good)
    for (let count = 0, state = seed; count < 40; count++) {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0
      bytes[state % bytes.length] = (state >>> 16) & 255
    }
    writeFileSync(path, bytes)
    expect(Array.isArray(checkPdf({ path, spec, part: 'pages' }).findings)).toBe(true)
  }
})

test('the sample book of 30 pages is read as it was written', async () => {
  const book = pageBook(30)
  const made = await exportPrint(requestFor(book, folder))
  if (made.kind !== 'done') throw new Error(made.kind)
  const report = await check(readFileSync(made.paths[0] ?? ''), book.spec)
  expect(report.pages).toBe(30)
  expect(report.findings.filter(({ kind }) => kind !== 'resolution')).toEqual([])
})
