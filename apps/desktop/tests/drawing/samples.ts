import { crc32, deflateSync } from 'node:zlib'
import type {
  Background,
  Book,
  Color,
  Crop,
  Page,
  PageObject,
  Paragraph,
  Photo,
  PhotoFrame,
  Run,
  TextBox,
  TextLook,
  TextStyle,
} from '@photobook/core'
import { bundledFaces } from '@photobook/text'

type Pick = <Value>(values: readonly Value[]) => Value
type Random = { next: () => number; pick: Pick; between: (from: number, to: number) => number }

function randomFrom(seed: number): Random {
  let state = seed
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  return {
    next,
    pick: (values) => {
      const value = values[Math.floor(next() * values.length)]
      if (value === undefined) throw new Error('Nothing to pick from')
      return value
    },
    between: (from, to) => from + next() * (to - from),
  }
}

const words = [
  'the harbour was quiet and every office window stood open; we walked — slowly — to the café',
  'naïve Ångström façade señor Łódź Straße “first light” well-known 1,250 km (about) it’s done…',
  'Το καλοκαίρι φύγαμε για τη θάλασσα και μείναμε στο νησί ώς τον Σεπτέμβρη',
  'Летом мы поехали к морю и долго гуляли по берегу, пока ещё не стемнело',
].map((text) => text.split(' '))

const black: Color = { space: 'rgb', r: 20, g: 20, b: 24 }
const colors: Color[] = [
  black,
  { space: 'rgb', r: 150, g: 40, b: 60 },
  { space: 'cmyk', c: 80, m: 40, y: 10, k: 20 },
]
const body: TextLook = {
  family: 'Lato',
  weight: 400,
  italic: false,
  size: 11,
  color: black,
  underline: false,
  capitals: false,
  baseline: 'normal',
  letterSpacing: 0,
}

const styles: Record<string, TextStyle> = {
  body: {
    id: 'body',
    name: 'Body',
    text: body,
    paragraph: {
      align: 'left',
      lineSpacing: 1.4,
      spaceBefore: 0,
      spaceAfter: 4,
      firstLineIndent: 0,
      list: 'none',
    },
  },
}

function sampleParagraph(seed: number): Paragraph {
  const random = randomFrom(seed * 7919 + 1)
  const language = random.pick(words)
  const face = random.pick(bundledFaces)
  const base = { family: face.family, weight: face.weight, italic: face.italic }
  const runs: Run[] = Array.from({ length: 1 + Math.floor(random.next() * 4) }, () => {
    const text = Array.from({ length: 3 + Math.floor(random.next() * 14) }, () =>
      random.pick(language),
    )
    return {
      text: `${text.join(' ')} `,
      look: {
        ...base,
        size: random.pick([9, 11, 14, 18]),
        color: random.pick(colors),
        underline: random.next() < 0.15,
        capitals: random.next() < 0.15,
        baseline: random.pick(['normal', 'normal', 'normal', 'normal', 'raised', 'lowered']),
        letterSpacing: random.pick([0, 0, 0, 40, -10]),
      },
    }
  })
  return {
    styleId: 'body',
    look: {
      align: random.pick(['left', 'center', 'right', 'justify', 'justify']),
      lineSpacing: random.pick([1.1, 1.4, 1.8]),
      firstLineIndent: random.pick([0, 0, 12]),
      list: random.pick(['none', 'none', 'none', 'bullet', 'number']),
    },
    runs,
  }
}

const place = { angle: 0, groupId: null, locked: false, hidden: false, name: null }
const plainCrop: Crop = {
  x: 0.5,
  y: 0.5,
  zoom: 1,
  angle: 0,
  quarterTurns: 0,
  flipX: false,
  flipY: false,
  fit: 'cover',
}
const plainLook = {
  filter: 'none',
  brightness: 0,
  contrast: 0,
  warmth: 0,
  saturation: 0,
  enhance: 0,
} as const

const textBox = (id: string, box: Partial<TextBox>): TextBox => ({
  ...place,
  id,
  kind: 'text',
  storyId: id,
  x: 0,
  y: 0,
  width: 200,
  height: 200,
  verticalAlign: 'top',
  inset: 6,
  background: null,
  columns: 1,
  columnGap: 0,
  ...box,
})

const page = (index: number, objects: PageObject[], background: Background | null): Page => ({
  id: `page${index}`,
  kind: 'page',
  order: index,
  layoutId: null,
  background,
  locked: false,
  numberHidden: index % 7 === 3,
  objects,
})

const photos: Photo[] = [
  [400, 300],
  [300, 420],
  [512, 200],
].map(([width = 0, height = 0], index) => ({
  id: `photo${index}`,
  fingerprint: `print${index}`,
  name: `Sample ${index}.png`,
  sourceKind: 'file',
  sourcePath: null,
  width,
  height,
  takenAt: '2024-07-03T18:20:00',
  dateFrom: 'photo',
  location: null,
  caption: 'Low tide',
  rating: 0,
  favorite: false,
  hidden: false,
  analysis: null,
}))

export function samplePixels({ width, height }: Photo): Uint8Array {
  const pixels = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ring = Math.sin(Math.hypot(x - width * 0.3, y - height * 0.4) / 18) * 40
      const top = x < width / 4 && y < height / 4 ? 60 : 0
      pixels.set(
        [
          Math.round(50 + (150 * x) / width + ring),
          Math.round(90 + (100 * y) / height + top),
          Math.round(190 - (120 * x) / width - ring),
        ],
        (y * width + x) * 3,
      )
    }
  }
  return pixels
}

const chunk = (type: string, data: Uint8Array) => {
  const content = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(data.length)
  check.writeUInt32BE(crc32(content))
  return Buffer.concat([length, content, check])
}

export function png(width: number, height: number, pixels: Uint8Array): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header.set([8, 2], 8)
  const rows = Buffer.alloc(height * (width * 3 + 1))
  for (let y = 0; y < height; y++) {
    rows.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function sampleFrame(id: string, random: Random, box: Partial<PhotoFrame>): PhotoFrame {
  return {
    ...place,
    id,
    kind: 'photo',
    photoId: random.pick(photos).id,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    angle: random.pick([0, 0, -8, 15]),
    crop: {
      x: random.next(),
      y: random.next(),
      zoom: random.pick([1, 1, 1.6, 3]),
      angle: random.pick([0, 0, 4, -11]),
      quarterTurns: random.pick([0, 0, 1, 2, 3]),
      flipX: random.next() < 0.3,
      flipY: random.next() < 0.2,
      fit: random.pick(['cover', 'cover', 'cover', 'whole']),
    },
    shape: random.pick(['rectangle', 'rounded', 'oval']),
    cornerRadius: random.pick([10, 25, 50]),
    border: random.pick([
      null,
      { width: 4, color: black, position: 'inside' },
      { width: 6, color: { space: 'rgb', r: 250, g: 240, b: 220 }, position: 'outside' },
    ]),
    shadow: random.pick([null, { kind: 'soft', opacity: 0.6 }, { kind: 'strong', opacity: 0.8 }]),
    look: {
      ...plainLook,
      filter: random.pick(['none', 'mono', 'warm', 'cool', 'faded']),
      brightness: random.pick([0, 0.2, -0.2]),
      contrast: random.pick([0, 0.3]),
      warmth: random.pick([0, 0.5]),
      saturation: random.pick([0, -0.5, 0.4]),
    },
    background: { space: 'rgb', r: 235, g: 235, b: 225 },
    captionId: null,
    ...box,
  }
}

const backgrounds: (Background | null)[] = [
  null,
  { kind: 'color', color: { space: 'rgb', r: 244, g: 238, b: 226 } },
  { kind: 'photo', photoId: 'photo0', fade: 0.7, crop: { ...plainCrop, zoom: 1.2 } },
  ...['dots', 'stripes', 'grid'].map((pattern) => ({
    kind: 'pattern' as const,
    pattern,
    colors: [
      { space: 'rgb' as const, r: 238, g: 243, b: 246 },
      { space: 'rgb' as const, r: 214, g: 226, b: 232 },
    ],
  })),
]

function book(pages: Page[], stories: Book['stories'], trim: Book['spec']['trim']): Book {
  return {
    id: 'book',
    title: 'A week by the sea',
    subtitle: '',
    author: 'Sample Author',
    createdAt: '2024-07-03T00:00:00Z',
    changedAt: '2024-07-03T00:00:00Z',
    spec: {
      size: '10x8',
      trim,
      cover: 'softcover',
      paper: 'standard',
      profile: {
        id: 'generic',
        name: 'Generic print shop',
        exportedPage: null,
        bleed: { top: 9, bottom: 9, outside: 9, inside: 0 },
        safeMargin: 18,
        hardcoverSafeMargin: 72,
        exportedCover: null,
        spineWidth: null,
        flapWidth: null,
        hingeWidth: null,
        coverWrap: null,
        enteredFor: null,
        color: 'cmyk',
        pageFileLimit: 0,
        coverFileLimit: 0,
        spreads: false,
        cropMarks: false,
      },
    },
    theme: null,
    styles,
    stories,
    photos: Object.fromEntries(photos.map((photo) => [photo.id, photo])),
    albums: [],
    chapters: [{ id: 'one', name: 'Arrival', startPageId: 'page0' }],
    notes: [],
    pageNumbers: { shown: true, position: 'outside', edge: 'bottom', start: 1, styleId: 'body' },
    cover: { ...page(0, [], null), id: 'cover', kind: 'cover' },
    pages,
  }
}

export function pageBook(count: number): Book {
  const stories: Book['stories'] = {}
  const pages = Array.from({ length: count }, (_, index) => {
    const random = randomFrom(index * 104729 + 7)
    const id = `text${index}`
    const columns = random.pick([1, 1, 2, 3])
    stories[id] = {
      id,
      paragraphs: [
        ...[index * 2 + 500, index * 2 + 501].map(sampleParagraph),
        {
          styleId: 'body',
          runs: [
            { field: 'chapterName' },
            { text: ', ' },
            { field: 'photoCaption' },
            { text: ', ' },
            { field: 'photoDate' },
          ],
        },
      ],
    }
    const frames = Array.from({ length: index % 4 }, (_unused, slot) =>
      sampleFrame(`frame${index}-${slot}`, random, {
        x: 30 + slot * 150,
        y: random.between(-15, 40),
        width: random.between(90, 170),
        height: random.between(90, 170),
        captionId: slot ? null : id,
      }),
    )
    const objects: PageObject[] = [
      {
        ...place,
        id: `shape${index}`,
        kind: 'shape',
        shape: random.pick(['rectangle', 'oval']),
        x: 300,
        y: 250,
        width: 160,
        height: 100,
        angle: random.pick([0, 20]),
        fill: random.pick(colors),
        border: { width: 3, color: { space: 'rgb', r: 230, g: 180, b: 40 }, position: 'inside' },
      },
      ...frames,
      textBox(id, {
        x: 30,
        y: 215,
        width: 420,
        height: 165,
        angle: random.pick([0, 0, 5]),
        columns,
        columnGap: 14,
        verticalAlign: random.pick(['top', 'middle', 'bottom']),
        background: random.pick([null, { space: 'rgb', r: 252, g: 250, b: 240 }]),
      }),
      {
        ...place,
        id: `line${index}`,
        kind: 'line',
        x: 30,
        y: 395,
        width: 400,
        height: 10,
        angle: random.pick([0, -3]),
        color: random.pick(colors),
        thickness: random.pick([0.5, 2]),
      },
      sampleFrame(`empty${index}`, random, { photoId: null, x: 400, y: 10 }),
    ]
    return page(index, objects, backgrounds[index % backgrounds.length] ?? null)
  })
  return book(pages, stories, { width: 500, height: 420 })
}

export function paragraphBook(count: number): Book {
  const ids = Array.from({ length: count }, (_, index) => `text${index}`)
  const stories = Object.fromEntries(
    ids.map((id, index) => [id, { id, paragraphs: [sampleParagraph(index)] }]),
  )
  const pages = ids.map((id, index) => ({
    ...page(index, [textBox(id, { width: 230 + (index % 5) * 15, height: 700 })], null),
    numberHidden: true,
  }))
  return book(pages, stories, { width: 300, height: 700 })
}
