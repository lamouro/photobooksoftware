import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { type Book, type BookSpec, createBook, includedProfiles, makeSpec } from '@photobook/core'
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

const plainStream = (data: string, more = '') =>
  `<</Length ${data.length}${more}>>\nstream\n${data}\nendstream`
const red = 'BT /F 12 Tf 1 0 0 rg (Hello) Tj ET'
const base85 = (text: string) => {
  const bytes = Buffer.from(text)
  const groups = Array.from({ length: Math.ceil(bytes.length / 4) }, (_, index) => {
    const part = bytes.subarray(index * 4, index * 4 + 4)
    const number = Buffer.concat([part, Buffer.alloc(4 - part.length)]).readUInt32BE()
    const digits = [4, 3, 2, 1, 0].map((power) =>
      String.fromCharCode(33 + (Math.floor(number / 85 ** power) % 85)),
    )
    return digits.join('').slice(0, part.length + 1)
  })
  return `<~${groups.join('')}~>`
}

test.each([
  ['hex', plainStream(`${Buffer.from(red).toString('hex')}>`, '/Filter/ASCIIHexDecode')],
  ['base 85', plainStream(base85(red), '/Filter[/A85]')],
  [
    'base 85 around Flate',
    plainStream(
      `${deflateSync(red).toString('hex')}>`,
      '/Filter[/ASCIIHexDecode/FlateDecode]/DecodeParms[null null]',
    ),
  ],
])('contents packed as %s are read', async (_name, contents) => {
  const report = await check(raw(...tree, page(), contents))
  expect(report.colors).toEqual(['rgb'])
  expect(report.findings.map(({ kind }) => kind)).not.toContain('unread')
})

const packed = deflateSync(red.repeat(50)).toString('latin1')
const flate = '/Filter/FlateDecode'
const form = (contents: string) => [
  page('/Resources<</XObject<</F 5 0 R>>>>'),
  stream('/F Do'),
  contents,
]
test.each<[string, string[]]>([
  ['contents that are damaged', [page(), plainStream('this is not packed', flate)]],
  ['contents that are cut off', [page(), plainStream(packed.slice(0, 40), flate)]],
  ['contents packed in a way that isn’t known', [page(), plainStream('x', '/Filter/LZWDecode')]],
  ['contents that aren’t there', [page()]],
  ['a form that is damaged', form(plainStream('no', `/Subtype/Form${flate}`))],
  [
    'a pattern that is damaged',
    [
      page('/Resources<</Pattern<</P 5 0 R>>>>'),
      stream('/Pattern cs /P scn 0 0 9 9 re f'),
      plainStream('no', `/PatternType 1${flate}`),
    ],
  ],
])('%s are reported, never passed', async (_name, objects) => {
  const { findings } = await check(raw(...tree, ...objects))
  expect(findings).toContainEqual({ kind: 'unread', pages: [1] })
})

test('an empty page is nothing to report', async () => {
  const blank = page().replace('/Contents 4 0 R', '')
  const { findings } = await check(raw(...tree, blank))
  expect(findings.map(({ kind }) => kind)).toEqual(['tooFew'])
})

const box = (type: string, body: Buffer) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(8 + body.length)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, body])
}
const codestream = (channels: number) =>
  Buffer.concat([
    Buffer.from('ff4fff510000', 'hex'),
    Buffer.alloc(34),
    Buffer.from([0, channels]),
    Buffer.alloc(9),
  ])
const colored = (...color: number[]) =>
  Buffer.concat([
    box('jP  ', Buffer.from('0d0a870a', 'hex')),
    box('jp2h', Buffer.concat([box('ihdr', Buffer.alloc(14)), box('colr', Buffer.from(color))])),
    box('jp2c', codestream(3)),
  ])
const profiled = (name: string) =>
  colored(2, 0, 0, ...Buffer.alloc(16), ...Buffer.from(name), ...Buffer.alloc(8))
test.each<[string, Buffer, string[]]>([
  ['screen colors', colored(1, 0, 0, 0, 0, 0, 16), ['rgb']],
  ['gray', colored(1, 0, 0, 0, 0, 0, 17), ['gray']],
  ['print colors', colored(1, 0, 0, 0, 0, 0, 12), ['cmyk']],
  ['its own screen profile', profiled('RGB '), ['rgb']],
  ['its own print profile', profiled('CMYK'), ['cmyk']],
  ['three channels and no name', codestream(3), ['rgb']],
  ['four channels and no name', codestream(4), ['cmyk']],
])('a JPEG 2000 picture in %s is known by its own data', async (_name, data, colors) => {
  const about = '/Subtype/Image/Width 600/Height 600/Filter/JPXDecode'
  const report = await check(raw(...tree, ...form(plainStream(data.toString('latin1'), about))))
  expect(report.colors).toEqual(colors)
})

test('a picture in a pattern is measured at the size of the pattern', async () => {
  const report = await check(
    raw(
      ...tree,
      page('/Resources<</Pattern<</P 5 0 R>>>>'),
      stream('/Pattern cs /P scn 0 0 100 100 re f'),
      stream('/I Do', '/PatternType 1/Matrix[100 0 0 100 0 0]/Resources<</XObject<</I 6 0 R>>>>'),
      plainStream('x', '/Subtype/Image/Width 10/Height 10/ColorSpace/DeviceCMYK'),
    ),
  )
  expect(report.density).toBe(7)
  expect(report.findings).toContainEqual({ kind: 'resolution', pages: [1], density: 7 })
})

const marked = { ...spec, profile: { ...home!, ...printer, id: 'shop', bookPrinter: false } }
const withMarks = { ...marked, profile: { ...marked.profile, cropMarks: true } }
const boxes = (size: [number, number], trim: number[], bleed?: number[]) =>
  make(
    (each) => {
      const [x = 0, y = 0, right = 0, top = 0] = trim
      each.setTrimBox(x, y, right - x, top - y)
      const [left = 0, low = 0, far = 0, high = 0] = bleed ?? []
      if (bleed) each.setBleedBox(left, low, far - left, high - low)
    },
    20,
    size,
  )
const marks: [number, number] = [639, 792]
const trimmed = [27, 36, 603, 756]
test.each<[string, BookSpec, () => Promise<PDFDocument>, number, string[]]>([
  ['on every side', spec, () => boxes([585, 738], [0, 9, 576, 729]), 9, []],
  ['on no side', spec, () => boxes([585, 738], [0, 9, 576, 729], [0, 9, 576, 729]), 0, ['noBleed']],
  ['outside the marks', withMarks, () => boxes(marks, trimmed, [18, 27, 612, 765]), 9, []],
  ['on one side', withMarks, () => boxes(marks, trimmed, [27, 36, 612, 756]), 0, ['noBleed']],
  ['above only', withMarks, () => boxes(marks, trimmed, [18, 36, 612, 765]), 0, ['noBleed']],
  ['that is thin', withMarks, () => boxes(marks, trimmed, [23, 32, 607, 760]), 4, ['noBleed']],
  ['the same as the page', spec, () => boxes([585, 738], [0, 0, 585, 738]), 0, []],
])('bleed %s is measured', async (_name, wanted, file, bleed, kinds) => {
  const report = await check(await file(), wanted)
  expect(report.bleed).toBe(bleed)
  expect(report.findings.map(({ kind }) => kind)).toEqual(kinds)
})

test('a turned page has its bleed measured the right way round', async () => {
  const wide = await make(
    (each) => {
      each.setRotation(degrees(90))
      each.setTrimBox(9, 0, 720, 576)
    },
    20,
    [738, 585],
  )
  expect(await check(wide)).toMatchObject({ bleed: 9, findings: [] })
})

const magazine = (cropMarks: boolean) =>
  createBook(
    makeSpec({
      size: 'magazine',
      cover: 'softcover',
      paper: 'standard',
      profile: {
        ...printer,
        id: 'shop',
        bookPrinter: false,
        cropMarks,
        exportedPage: { width: 621, height: 810 },
        exportedCover: { width: 1260, height: 810 },
        spineWidth: 18,
        enteredFor: { pages: 24, paper: 'standard' },
      },
    }),
  )
const inSpreads = (cropMarks: boolean) =>
  createBook(
    makeSpec({
      size: '8x10',
      cover: 'softcover',
      paper: 'standard',
      profile: { ...printer, id: 'shop', bookPrinter: false, spreads: true, cropMarks },
    }),
  )
test.each<[string, Book]>([
  ['magazine', magazine(false)],
  ['magazine with crop marks', magazine(true)],
  ['book in spreads', inSpreads(false)],
  ['book in spreads with crop marks', inSpreads(true)],
])('both files this app makes of a %s have nothing wrong', async (_name, book) => {
  const made = await exportPrint(requestFor(book, folder))
  if (made.kind !== 'done') throw new Error(JSON.stringify(made))
  const [pages = '', cover = ''] = made.paths
  expect((await check(readFileSync(pages), book.spec)).findings).toEqual([])
  expect((await check(readFileSync(cover), book.spec, 'cover')).findings).toEqual([])
})

test('single pages are the wrong size for a printer that asks for spreads', async () => {
  const { findings } = await check(await make(), inSpreads(false).spec)
  expect(findings).toEqual([
    {
      kind: 'size',
      pages: all.slice(1, -1),
      found: { width, height },
      wanted: { width: 1170, height },
    },
  ])
})
