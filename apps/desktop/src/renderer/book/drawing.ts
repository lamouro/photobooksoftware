import type { Book, Id, Page, TextBox } from '@photobook/core'
import {
  applyLook,
  changesPixels,
  describePage,
  drawPage,
  pageSheet,
  type PhotoItem,
  type Sheet,
} from '@photobook/render'
import { Fonts } from '@photobook/text'
import { photoAddress } from './address.ts'

type Picture = ImageBitmap | OffscreenCanvas

const fonts = new Fonts()

async function readFont(file: string): Promise<Uint8Array> {
  const reply = await fetch(`/fonts/${file}`)
  if (!reply.ok) throw new Error(`${file} is not in the app`)
  return new Uint8Array(await reply.arrayBuffer())
}

function frontOf({ spec: { trim, profile } }: Book): { sheet: Sheet; left: number } {
  const left = (profile.flapWidth ?? 0) + trim.width + (profile.spineWidth ?? 0)
  return {
    sheet: {
      trim: { width: left + trim.width + (profile.flapWidth ?? 0), height: trim.height },
      bleed: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    left,
  }
}

const sheetOf = (book: Book, page: Page): { sheet: Sheet; left: number } =>
  page.kind === 'cover' ? frontOf(book) : { sheet: pageSheet(book, page), left: 0 }

const loadFonts = ({ styles, stories }: Book): Promise<void> =>
  fonts.load(styles, Object.values(stories), readFont)

export async function textLayout(book: Book, page: Page, box: TextBox) {
  await loadFonts(book)
  const { items } = describePage(book, page, fonts, sheetOf(book, page).sheet)
  return items.flatMap((item) =>
    item.kind === 'text' && item.objectId === box.id ? [item] : [],
  )[0]
}

async function readPicture(item: PhotoItem, address: string): Promise<Picture | null> {
  const reply = await fetch(address)
  if (!reply.ok) return null
  const picture = await createImageBitmap(await reply.blob())
  if (!changesPixels(item.look)) return picture
  const canvas = new OffscreenCanvas(picture.width, picture.height)
  const context = canvas.getContext('2d')
  if (!context) return picture
  context.drawImage(picture, 0, 0)
  const pixels = context.getImageData(0, 0, picture.width, picture.height)
  applyLook(pixels.data, 4, item.look)
  context.putImageData(pixels, 0, 0)
  return canvas
}

export async function pagePicture(
  book: Book,
  page: Page,
  sessionId: Id,
  height: number,
): Promise<OffscreenCanvas> {
  await loadFonts(book)
  const { trim } = book.spec
  const { sheet, left } = sheetOf(book, page)
  const drawing = describePage(book, page, fonts, sheet)
  const pictures = new Map<PhotoItem, Picture | null>()
  for (const item of drawing.items) {
    const photo = item.kind === 'photo' && book.photos[item.photoId]
    if (!photo) continue
    pictures.set(item, await readPicture(item, photoAddress(sessionId, photo, 'preview')))
  }
  const scale = height / trim.height
  const canvas = new OffscreenCanvas(Math.round(trim.width * scale), height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  context.scale(scale, scale)
  context.translate(-left, 0)
  drawPage(context, drawing, {
    fonts,
    picture: (item) => pictures.get(item) ?? null,
    pixelsPerPoint: scale,
    editor: false,
  })
  return canvas
}
