import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  applyCommands,
  blankPage,
  type Book,
  type BookSpec,
  coverGeometry,
  createBook,
  type Page,
  type Photo,
  type PhotoFrame,
  type Run,
  type TextBox,
} from '@photobook/core'
import { bundledFaces, type FontFace, Fonts } from '@photobook/text'
import { describe, expect, test } from 'vitest'
import {
  acceptWarning,
  checkBook,
  type CheckId,
  type CheckInput,
  describeBook,
  type Warning,
} from '../src/check/index.ts'

const readFont = (file: string) =>
  readFileSync(fileURLToPath(new URL(`../../text/fonts/${file}`, import.meta.url)))
const fontsOf = (faces: FontFace[]) => {
  const loaded = new Fonts(faces)
  for (const face of faces) loaded.add(face, readFont(face.file))
  return loaded
}
const fonts = fontsOf(bundledFaces)

const spec: BookSpec = {
  size: '8x10',
  trim: { width: 576, height: 720 },
  cover: 'softcover',
  paper: 'standard',
  profile: {
    id: 'blurb-style',
    name: 'Blurb-style photo book',
    exportedPage: { width: 585, height: 738 },
    bleed: { top: 9, bottom: 9, outside: 9, inside: 0 },
    safeMargin: 18,
    hardcoverSafeMargin: 72,
    exportedCover: { width: 1180, height: 738 },
    spineWidth: 10,
    flapWidth: null,
    hingeWidth: null,
    coverWrap: null,
    enteredFor: { pages: 20, paper: 'standard' },
    color: 'cmyk',
    pageFileLimit: 0,
    coverFileLimit: 0,
    spreads: false,
    cropMarks: false,
  },
}
const place = { angle: 0, groupId: null, locked: false, hidden: false, name: null }
const plainLook = {
  filter: 'none',
  brightness: 0,
  contrast: 0,
  warmth: 0,
  saturation: 0,
  enhance: 0,
} as const
const crop = {
  x: 0.5,
  y: 0.5,
  zoom: 1,
  angle: 0,
  quarterTurns: 0,
  flipX: false,
  flipY: false,
  fit: 'cover',
} as const

const frame = (id: string, photoId: string | null, change: Partial<PhotoFrame> = {}) =>
  ({
    ...place,
    id,
    kind: 'photo',
    photoId,
    x: 100,
    y: 100,
    width: 360,
    height: 270,
    crop,
    shape: 'rectangle',
    cornerRadius: 0,
    border: null,
    shadow: null,
    look: plainLook,
    background: null,
    captionId: null,
    ...change,
  }) satisfies PhotoFrame

const text = (id: string, change: Partial<TextBox> = {}) =>
  ({
    ...place,
    id,
    kind: 'text',
    storyId: `story-${id}`,
    x: 100,
    y: 400,
    width: 360,
    height: 60,
    verticalAlign: 'top',
    inset: 0,
    background: null,
    columns: 1,
    columnGap: 0,
    ...change,
  }) satisfies TextBox

const photo = (id: string): Photo => ({
  id,
  fingerprint: `print-${id}`,
  name: `${id}.jpg`,
  sourceKind: 'file',
  sourcePath: null,
  width: 4000,
  height: 3000,
  takenAt: null,
  dateFrom: null,
  location: null,
  caption: '',
  rating: 0,
  favorite: false,
  hidden: false,
  analysis: null,
})

function cleanBook(): Book {
  const book = createBook(spec, { title: 'By the sea' })
  const ids = Array.from({ length: 20 }, (_, index) => `photo${index}`)
  return {
    ...book,
    photos: Object.fromEntries(ids.map((id) => [id, photo(id)])),
    stories: Object.fromEntries(
      ids.map((_, index) => [
        `story-text${index}`,
        {
          id: `story-text${index}`,
          paragraphs: [{ styleId: 'body', runs: [{ text: 'Low tide at the harbour' }] }],
        },
      ]),
    ),
    pages: ids.map((id, order): Page => ({
      ...blankPage(),
      id: `page${order}`,
      order,
      objects: [frame(`frame${order}`, id), text(`text${order}`)],
    })),
  }
}

const check = (book: Book, change: Partial<CheckInput> = {}) =>
  checkBook({ book, drawings: describeBook(book, change.fonts ?? fonts), fonts, ...change })

const onPage = (book: Book, index: number, change: (page: Page) => Partial<Page>): Book => ({
  ...book,
  pages: book.pages.map((page, at) => (at === index ? { ...page, ...change(page) } : page)),
})
const withObject = (book: Book, index: number, id: string, change: object): Book =>
  onPage(book, index, ({ objects }) => ({
    objects: objects.map((each) => (each.id === id ? { ...each, ...change } : each)),
  }))
const withRuns = (book: Book, index: number, runs: Run[]): Book => ({
  ...book,
  stories: {
    ...book.stories,
    [`story-text${index}`]: {
      id: `story-text${index}`,
      paragraphs: [{ styleId: 'body', runs }],
    },
  },
})
const withProfile = (book: Book, change: Partial<BookSpec['profile']>): Book => ({
  ...book,
  spec: { ...book.spec, profile: { ...book.spec.profile, ...change } },
})
const withFace = (book: Book, x: number, y: number): Book => ({
  ...book,
  photos: {
    ...book.photos,
    photo2: {
      ...photo('photo2'),
      analysis: {
        sharpness: 1,
        brightness: 0.5,
        lookalike: '',
        faces: [{ x, y, width: 0.1, height: 0.1 }],
      },
    },
  },
})

const red = { space: 'rgb', r: 255, g: 0, b: 0 } as const
const gray = ([r, g, b]: [number, number, number]): [number, number, number] => {
  const middle = (r + g + b) / 3
  return [middle, middle, middle]
}
const flat = (r: number, g: number, b: number) => ({
  width: 2,
  height: 2,
  data: Uint8Array.from(Array.from({ length: 4 }, () => [r, g, b, 255]).flat()),
})

const clean = cleanBook()
const long = 'The tide went out and we walked a long way over the wet sand. '.repeat(6)

type Sample = {
  name: string
  id: CheckId
  book: Book
  input?: Partial<CheckInput>
  wanted?: Partial<Warning>
}
const samples: Sample[] = [
  {
    name: 'an odd page count',
    id: 'CHK-1',
    book: { ...clean, pages: [...clean.pages, { ...blankPage(), id: 'extra', order: 20 }] },
    wanted: { level: 'stop', blocks: 'print', pageId: null },
  },
  {
    name: 'too few pages',
    id: 'CHK-1',
    book: { ...clean, pages: clean.pages.slice(0, 18) },
    wanted: { level: 'stop' },
  },
  {
    name: 'a missing original',
    id: 'CHK-2',
    book: clean,
    input: { missingOriginals: ['photo3', 'photo-not-placed'] },
    wanted: { level: 'stop', objectId: 'frame3', help: 'findPhotos' },
  },
  {
    name: 'a cover measured for another page count',
    id: 'CHK-3',
    book: withProfile(clean, { enteredFor: { pages: 40, paper: 'standard' } }),
    wanted: { level: 'stop', blocks: 'cover', help: 'enterSize' },
  },
  {
    name: 'a cover measured for another paper',
    id: 'CHK-3',
    book: withProfile(clean, { enteredFor: { pages: 20, paper: 'premium' } }),
    wanted: { blocks: 'cover' },
  },
  {
    name: 'estimated pages for the Blurb-style profile',
    id: 'CHK-4',
    book: withProfile(clean, { exportedPage: null }),
    wanted: { level: 'stop', blocks: 'print' },
  },
  {
    name: 'an estimated cover for the Blurb-style profile',
    id: 'CHK-4',
    book: withProfile(clean, { exportedCover: null }),
    wanted: { level: 'stop', blocks: 'cover' },
  },
  {
    name: 'estimated pages for another profile',
    id: 'CHK-4',
    book: withProfile(clean, { id: 'generic', exportedPage: null }),
    wanted: { level: 'warning', blocks: null },
  },
  {
    name: 'a font that is not there',
    id: 'CHK-5',
    book: withRuns(clean, 4, [{ text: 'Hello', look: { family: 'Lost Serif' } }]),
    wanted: { level: 'stop', objectId: 'text4' },
  },
  {
    name: 'text longer than its box',
    id: 'CHK-6',
    book: withRuns(clean, 5, [{ text: long }]),
    wanted: { level: 'stop', objectId: 'text5' },
  },
  {
    name: 'a photo under 150 DPI',
    id: 'CHK-7',
    book: withObject(clean, 2, 'frame2', {
      crop: { ...crop, zoom: 4 },
      x: 30,
      width: 500,
      height: 375,
    }),
    wanted: { level: 'warning', tone: 'bad', objectId: 'frame2' },
  },
  {
    name: 'a photo at 199 DPI',
    id: 'CHK-8',
    book: {
      ...clean,
      photos: { ...clean.photos, photo2: { ...photo('photo2'), width: 999, height: 750 } },
    },
    wanted: { level: 'warning', tone: 'warn' },
  },
  {
    name: 'text in the safe margin',
    id: 'CHK-9',
    book: withObject(clean, 2, 'text2', { x: 12 }),
    wanted: { objectId: 'text2' },
  },
  {
    name: 'text across the fold',
    id: 'CHK-9',
    book: withObject(clean, 2, 'text2', { x: -40 }),
    wanted: { message: 'This text runs into the fold.' },
  },
  {
    name: 'a face near the edge',
    id: 'CHK-9',
    book: withObject(withFace(clean, 0.9, 0.5), 2, 'frame2', { x: 225 }),
    wanted: { objectId: 'frame2' },
  },
  {
    name: 'a face at the fold',
    id: 'CHK-9',
    book: withObject(withFace(clean, 0, 0.5), 2, 'frame2', { x: -10 }),
    wanted: { message: 'A face in this photo runs into the fold.' },
  },
  {
    name: 'a photo that stops at the trim',
    id: 'CHK-10',
    book: withObject(clean, 2, 'frame2', { x: 216, y: 0 }),
    wanted: { objectId: 'frame2' },
  },
  {
    name: 'an empty frame',
    id: 'CHK-11',
    book: withObject(clean, 2, 'frame2', { photoId: null }),
  },
  { name: 'an empty text box', id: 'CHK-11', book: withRuns(clean, 2, [{ text: ' ' }]) },
  {
    name: 'sample text',
    id: 'CHK-11',
    book: withRuns(clean, 2, [{ text: 'Lorem ipsum dolor sit amet' }]),
  },
  {
    name: 'text under 6 pt',
    id: 'CHK-12',
    book: withRuns(clean, 2, [{ text: 'Small print', look: { size: 5.5 } }]),
  },
  {
    name: 'a very thin line',
    id: 'CHK-12',
    book: withObject(clean, 2, 'frame2', {
      border: { width: 0.2, color: red, position: 'inside' },
    }),
  },
  {
    name: 'pale text on paper',
    id: 'CHK-13',
    book: withRuns(clean, 2, [
      { text: 'Pale', look: { color: { space: 'rgb', r: 230, g: 230, b: 230 } } },
    ]),
  },
  {
    name: 'dark text on a dark photo',
    id: 'CHK-13',
    book: withObject(clean, 2, 'text2', { y: 200 }),
    input: { pixels: () => flat(12, 14, 20) },
  },
  {
    name: 'a color print cannot show',
    id: 'CHK-14',
    book: withRuns(clean, 2, [{ text: 'Bright', look: { color: red } }]),
    input: { printed: gray },
  },
  {
    name: 'a photo with colors print cannot show',
    id: 'CHK-14',
    book: clean,
    input: {
      printed: gray,
      pixels: ({ photoId }) => (photoId === 'photo2' ? flat(0, 220, 40) : null),
    },
    wanted: { objectId: 'frame2' },
  },
  {
    name: 'a photo used on two pages',
    id: 'CHK-15',
    book: withObject(clean, 6, 'frame6', { photoId: 'photo2' }),
    wanted: { level: 'note', message: '“photo2.jpg” is on pages 3 and 7.' },
  },
  {
    name: 'a hidden object',
    id: 'CHK-16',
    book: withObject(clean, 2, 'frame2', { hidden: true }),
    wanted: { level: 'note', objectId: 'frame2' },
  },
  {
    name: 'a blank page',
    id: 'CHK-16',
    book: onPage(clean, 2, () => ({ objects: [] })),
    wanted: { level: 'note', pageId: 'page2', objectId: null },
  },
  {
    name: 'an AI caption nobody changed',
    id: 'CHK-16',
    book: { ...clean, aiTexts: { 'story-text2': 'Low tide at the harbour' } },
    wanted: { level: 'note', objectId: 'text2' },
  },
  {
    name: 'an AI photo caption shown in its box',
    id: 'CHK-16',
    book: {
      ...withObject(withRuns(clean, 2, [{ field: 'photoCaption' }]), 2, 'frame2', {
        captionId: 'text2',
      }),
      photos: { ...clean.photos, photo2: { ...photo('photo2'), caption: 'Low tide' } },
      aiTexts: { photo2: 'Low tide' },
    },
    wanted: { level: 'note', objectId: 'text2' },
  },
  {
    name: 'a character from another font',
    id: 'CHK-17',
    book: withRuns(clean, 2, [{ text: 'Θάλασσα', look: { family: 'Abril Fatface' } }]),
    wanted: { level: 'note' },
  },
  {
    name: 'an emoji',
    id: 'CHK-17',
    book: withRuns(clean, 2, [{ text: 'Sun 🌞' }]),
    wanted: { level: 'note' },
  },
]

test('a clean book shows nothing', () => {
  expect(check(clean, { printed: gray, pixels: () => flat(200, 200, 200) })).toEqual([])
})

test.each(samples)('$id catches $name and nothing else', ({ id, book, input, wanted = {} }) => {
  const found = check(book, input)
  expect(found.map((each) => each.check)).toContain(id)
  const others = found.filter((each) => each.check !== id)
  const expected = id === 'CHK-1' ? ['CHK-3', 'CHK-16'] : []
  expect(others.filter((each) => !expected.includes(each.check))).toEqual([])
  expect(found.find((each) => each.check === id)).toMatchObject(wanted)
})

test('all 17 checks have a sample', () => {
  const ids = new Set(samples.map(({ id }) => id))
  expect([...ids]).toEqual(Array.from({ length: 17 }, (_, index) => `CHK-${index + 1}`))
})

test('a font that may not be embedded stops the print', () => {
  const locked = fontsOf(bundledFaces.map((face) => ({ ...face, noEmbedding: true })))
  const found = check(clean, { fonts: locked })
  expect(found).toHaveLength(20)
  expect(found[0]).toMatchObject({ check: 'CHK-5', level: 'stop' })
})

test('an emoji drawn as a picture is mentioned', async () => {
  const book = withRuns(clean, 2, [{ text: 'Beach 😀' }])
  const pictured = fontsOf(bundledFaces)
  await pictured.load(book.styles, Object.values(book.stories), async (file) => readFont(file))
  expect(check(book, { fonts: pictured })).toMatchObject([
    { check: 'CHK-17', level: 'note', message: '“😀” prints as a picture, not as text.' },
  ])
})

test('the exact limits do not warn', () => {
  const atDensity = (width: number) =>
    check({
      ...clean,
      photos: { ...clean.photos, photo2: { ...photo('photo2'), width, height: width * 0.75 } },
    }).map((each) => each.check)
  expect(atDensity(1000)).toEqual([])
  expect(atDensity(750)).toEqual(['CHK-8'])
  expect(atDensity(749)).toEqual(['CHK-7'])
  expect(check(withRuns(clean, 2, [{ text: 'Six', look: { size: 6 } }]))).toEqual([])
  expect(check(withObject(clean, 2, 'text2', { x: 18 }))).toEqual([])
})

test('the first ones in the list stop the print', () => {
  const book = withObject(withRuns(clean, 5, [{ text: long }]), 2, 'frame2', { hidden: true })
  expect(check(book).map(({ level }) => level)).toEqual(['stop', 'note'])
})

describe('fixes', () => {
  const fixed = samples.flatMap(({ name, id, book, input }) =>
    check(book, input).flatMap(({ fixes, check: found }) =>
      fixes.map((fix) => ({ name, id, book, input, found, fix, label: fix.name })),
    ),
  )
  test('the plan’s fixes are offered', () => {
    expect([...new Set(fixed.map(({ found, label }) => `${found} ${label}`))]).toEqual([
      'CHK-6 Grow box',
      'CHK-6 Shrink text',
      'CHK-7 Make frame smaller',
      'CHK-8 Make frame smaller',
      'CHK-10 Extend to bleed',
    ])
  })
  test.each(fixed)('$label removes $found for $name', ({ book, input, fix }) => {
    expect(check(applyCommands(book, fix.commands), input)).toEqual([])
  })
  test('text that would not fit in a taller box can still shrink', () => {
    const low = withObject(withRuns(clean, 5, [{ text: long }]), 5, 'text5', { y: 640 })
    expect(check(low)[0]?.fixes.map(({ name }) => name)).toEqual(['Shrink text'])
  })
})

describe('accepting', () => {
  const book = withObject(clean, 2, 'text2', { x: 12 })
  const [warning] = check(book)
  const accepted = applyCommands(book, [acceptWarning(book, warning!)])

  test('an accepted warning stays accepted while its item is the same', () => {
    expect(check(accepted)).toMatchObject([{ check: 'CHK-9', accepted: true }])
    const elsewhere = withRuns(accepted, 8, [{ text: 'Other words' }])
    expect(check(elsewhere)).toMatchObject([{ accepted: true }])
  })
  test('it comes back when the item changes', () => {
    expect(check(withObject(accepted, 2, 'text2', { x: 11 }))).toMatchObject([{ accepted: false }])
    expect(check(withRuns(accepted, 2, [{ text: 'New words' }]))).toMatchObject([
      { accepted: false },
    ])
  })
  test('new wording does not bring back what was accepted under the old wording', () => {
    const { book: small } = samples.find(({ name }) => name === 'a photo under 150 DPI')!
    const [soft] = check(small)
    expect(soft).toMatchObject({ id: 'CHK-7:frame2', accepted: false })
    expect(soft!.message).toMatch(
      /^This photo is small for this space and may look soft in print\. It has \d+ DPI\.$/,
    )
    const old = { ...small, acceptedWarnings: { 'CHK-7:frame2': '1nn6okh-s16wk1' } }
    expect(check(old)).toMatchObject([{ check: 'CHK-7', accepted: true }])
  })
  test('a stop cannot be accepted', () => {
    const broken = withRuns(clean, 5, [{ text: long }])
    const [stop] = check(broken)
    const tried = applyCommands(broken, [acceptWarning(broken, stop!)])
    expect(check(tried)).toMatchObject([{ level: 'stop', accepted: false }])
  })
})

test('one photo laid across two facing pages is not a repeat', () => {
  const half = { photoId: 'photo2', groupId: 'pair' }
  const book = withObject(withObject(clean, 1, 'frame1', half), 2, 'frame2', half)
  expect(check(book)).toEqual([])
})

const layflat = (book: Book): Book => ({
  ...book,
  spec: {
    ...book.spec,
    cover: 'layflat',
    paper: 'layflat',
    profile: { ...book.spec.profile, enteredFor: { pages: 20, paper: 'layflat' } },
  },
})

test('a layflat photo may have a face at the fold, but text may not touch it', () => {
  const face = withObject(withFace(clean, 0, 0.5), 2, 'frame2', { x: -4 })
  expect(check(layflat(face))).toEqual([])
  expect(check(layflat(withObject(clean, 2, 'text2', { x: 10 })))).toMatchObject([
    { check: 'CHK-9' },
  ])
})

test('words and faces on the spine are measured against the spine', () => {
  const wide = withProfile(clean, { spineWidth: 36, exportedCover: { width: 1206, height: 738 } })
  const { panels, safe } = coverGeometry(wide)
  const { x, width } = panels.spine
  const messagesAt = (left: number) => {
    const title = text('title', {
      storyId: 'story-text0',
      x: left + 12 - 200,
      y: 300,
      width: 400,
      height: 24,
      angle: 90,
      verticalAlign: 'middle',
    })
    const book = { ...wide, cover: { ...wide.cover, objects: [title] } }
    return check(book).flatMap(({ objectId, message }) => (objectId === 'title' ? [message] : []))
  }
  const middle = x + width / 2 - 12
  expect(safe.spine.width).toBeGreaterThan(20)
  expect(messagesAt(middle)).toEqual([])
  expect(messagesAt(middle - 11)).toEqual(['This text runs into the fold.'])
  expect(messagesAt(middle + 11)).toEqual(['This text runs into the fold.'])
  expect(messagesAt(x + width + 6)).toEqual(['This text runs into the fold.'])

  const faceAt = (at: number) => {
    const face = { x: at / 1000, y: 0.5, width: 0.012, height: 0.03 }
    const analysis = { sharpness: 1, brightness: 0.5, lookalike: '', faces: [face] }
    const whole = frame('sky', 'photo0', { x: panels.back.x, y: 0, width: 1000, height: 750 })
    return check({
      ...wide,
      photos: { ...wide.photos, photo0: { ...photo('photo0'), analysis } },
      cover: { ...wide.cover, objects: [whole] },
    }).filter(({ check: id, objectId }) => id === 'CHK-9' && objectId === 'sky').length
  }
  expect(faceAt(x + width / 2 - 6)).toBe(0)
  expect(faceAt(x - 6)).toBe(1)
  expect(faceAt(x + width + 4)).toBe(1)
})
