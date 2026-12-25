import { fileURLToPath } from 'node:url'
import type { Book, Color, Page, PageObject, Photo, PhotoFrame, TextBox } from '@photobook/core'
import { Fonts } from '@photobook/text'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { pageBook, png, samplePixels } from '../../../apps/desktop/tests/drawing/samples.ts'
import type { ExportRequest } from '../src/index.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
export const parts = {
  worker: new URL('../src/worker.ts', import.meta.url),
  assets: `${root}export/assets`,
  fonts: `${root}text/fonts`,
}

export const black: Color = { space: 'rgb', r: 0, g: 0, b: 0 }
export const ink = (c: number, m: number, y: number, k: number): Color => ({
  space: 'cmyk',
  c,
  m,
  y,
  k,
})
const place = { angle: 0, groupId: null, locked: false, hidden: false, name: null }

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

export function frame(change: Partial<PhotoFrame>): PhotoFrame {
  return {
    ...place,
    id: 'frame',
    kind: 'photo',
    photoId: 'photo0',
    x: 60,
    y: 50,
    width: 200,
    height: 150,
    crop,
    shape: 'rectangle',
    cornerRadius: 0,
    border: null,
    shadow: null,
    look: { filter: 'none', brightness: 0, contrast: 0, warmth: 0, saturation: 0, enhance: 0 },
    background: null,
    captionId: null,
    ...change,
  }
}

export const textBox = (change: Partial<TextBox> = {}): TextBox => ({
  ...place,
  id: 'text',
  kind: 'text',
  storyId: 'story',
  x: 60,
  y: 240,
  width: 300,
  height: 90,
  verticalAlign: 'top',
  inset: 0,
  background: null,
  columns: 1,
  columnGap: 0,
  ...change,
})

export const rectangle = (id: string, fill: Color, size: number, x = 300): PageObject => ({
  ...place,
  id,
  kind: 'shape',
  shape: 'rectangle',
  x,
  y: 50,
  width: size,
  height: size,
  fill,
  border: null,
})

export function bookWith(objects: PageObject[][], text = 'Low tide at the harbour'): Book {
  const book = pageBook(1)
  const [sample] = book.pages
  if (!sample) throw new Error('No page')
  const body = book.styles.body
  if (!body) throw new Error('No style')
  const pages = objects.map((list, index): Page => ({
    ...sample,
    id: `page${index}`,
    order: index,
    background: null,
    objects: list,
  }))
  return {
    ...book,
    pages,
    styles: { body: { ...body, text: { ...body.text, color: black } } },
    stories: { story: { id: 'story', paragraphs: [{ styleId: 'body', runs: [{ text }] }] } },
  }
}

export const withProfile = (book: Book, change: Partial<Book['spec']['profile']>): Book => ({
  ...book,
  spec: { ...book.spec, profile: { ...book.spec.profile, ...change } },
})

export const photoFile = (photo: Photo): Buffer =>
  png(photo.width, photo.height, samplePixels(photo))

export const requestFor = (
  book: Book,
  folder: string,
  change: Partial<ExportRequest> = {},
): ExportRequest => ({
  book,
  folder,
  parts,
  readPhoto: (fingerprint, kind) => {
    const photo = Object.values(book.photos).find((each) => each.fingerprint === fingerprint)
    if (!photo) return null
    const file = photoFile(photo)
    return kind === 'original' ? file : sharp(file).jpeg({ quality: 85 }).toBuffer()
  },
  ...change,
})

export async function fontsFor(book: Book): Promise<Fonts> {
  const fonts = new Fonts()
  await fonts.load(book.styles, Object.values(book.stories), (file) =>
    readFile(`${parts.fonts}/${file}`),
  )
  return fonts
}
