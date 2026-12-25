import { type Book, type Id, type Page, pageSheet, coverGeometry } from '@photobook/core'
import { changesPixels, describePage, drawPage, type PhotoItem } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { readFont } from '../fonts.ts'
import { photoAddress } from './address.ts'
import { withLook } from '../editor/pictures.ts'

const fonts = new Fonts()

async function readPicture(item: PhotoItem, address: string): Promise<ImageBitmap | null> {
  const reply = await fetch(address)
  if (!reply.ok) return null
  const picture = await createImageBitmap(await reply.blob())
  return changesPixels(item.look) ? withLook(picture, item.look) : picture
}

const viewOf = (book: Book, page: Page) => {
  if (page.kind === 'page') return { sheet: pageSheet(book, page), left: 0, ...book.spec.trim }
  const { sheet, panels } = coverGeometry(book)
  const { x: left, width, height } = panels.front
  return { sheet, left, width, height }
}

export async function pagePicture(
  book: Book,
  page: Page,
  sessionId: Id,
  height: number,
): Promise<OffscreenCanvas> {
  await fonts.load(book.styles, Object.values(book.stories), readFont)
  const { sheet, left, width, height: whole } = viewOf(book, page)
  const drawing = describePage(book, page, fonts, sheet)
  const pictures = new Map<PhotoItem, ImageBitmap | null>()
  for (const item of drawing.items) {
    const photo = item.kind === 'photo' && book.photos[item.photoId]
    if (!photo) continue
    pictures.set(item, await readPicture(item, photoAddress(sessionId, photo, 'preview')))
  }
  const scale = height / whole
  const canvas = new OffscreenCanvas(Math.round(width * scale), height)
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
