import type { Book, Id, Photo } from '@photobook/core'
import { coverSheet } from '@photobook/layouts'
import { bleedBox, describePage, drawPage, pageSheet, type PhotoItem } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { scene } from './scene.ts'

export type SheetItem = { label: string; book: Book; pageIds: Id[] }
type Options = { columns: number; scale: number; trimmed: boolean }

const room = { gap: 16, label: 16 }

function canvas(width: number, height: number) {
  const context = new OffscreenCanvas(width, height).getContext('2d')
  if (!context) throw new Error('No canvas')
  return context
}

const pictures = new Map<string, OffscreenCanvas>()

function pictureOf(photo: Photo): OffscreenCanvas {
  const known = pictures.get(photo.id)
  if (known) return known
  const scale = 640 / Math.max(photo.width, photo.height)
  const [width, height] = [Math.round(photo.width * scale), Math.round(photo.height * scale)]
  const context = canvas(width, height)
  scene(context, Number(photo.id.replaceAll(/\D/g, '')))
  pictures.set(photo.id, context.canvas)
  return context.canvas
}

export async function drawSheet(
  items: SheetItem[],
  { columns, scale, trimmed }: Options,
): Promise<string> {
  const fonts = new Fonts()
  for (const book of new Set(items.map((item) => item.book))) {
    await fonts.load(book.styles, Object.values(book.stories), async (file) => {
      const reply = await fetch(`/fonts/${file}`)
      return new Uint8Array(await reply.arrayBuffer())
    })
  }
  const photos = Object.assign({}, ...items.map(({ book }) => book.photos)) as Book['photos']
  const picture = ({ photoId }: PhotoItem) => {
    const photo = photos[photoId]
    return photo ? pictureOf(photo) : null
  }
  const pages = items.map(({ book, pageIds }) =>
    [book.cover, ...book.pages]
      .filter(({ id }) => pageIds.includes(id))
      .map((page) => {
        const sheet = page.kind === 'cover' ? coverSheet(book) : pageSheet(book, page)
        const drawing = describePage(book, page, fonts, sheet)
        const box = trimmed ? { x: 0, y: 0, ...sheet.trim } : bleedBox(sheet)
        return { drawing, box }
      }),
  )
  const width = Math.max(
    ...pages.map((row) => row.reduce((sum, { box }) => sum + box.width * scale, 0)),
  )
  const height = Math.max(...pages.flat().map(({ box }) => box.height * scale))
  const rows = Math.ceil(items.length / columns)
  const output = canvas(
    Math.ceil(columns * (width + room.gap) + room.gap),
    Math.ceil(rows * (height + room.gap + room.label) + room.gap),
  )
  output.fillStyle = '#b8b8b8'
  output.fillRect(0, 0, output.canvas.width, output.canvas.height)
  for (const [index, row] of pages.entries()) {
    const top = room.gap + Math.floor(index / columns) * (height + room.gap + room.label)
    let left = room.gap + (index % columns) * (width + room.gap)
    output.fillStyle = '#222'
    output.font = '11px sans-serif'
    output.fillText(items[index]?.label ?? '', left, top + height + 12)
    for (const { drawing, box } of row) {
      const page = canvas(Math.round(box.width * scale), Math.round(box.height * scale))
      page.scale(scale, scale)
      page.translate(-box.x, -box.y)
      drawPage(page, drawing, { fonts, picture, pixelsPerPoint: scale, editor: true })
      output.drawImage(page.canvas, left, top)
      left += box.width * scale
    }
  }
  const blob = await output.canvas.convertToBlob({ type: 'image/png' })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let at = 0; at < bytes.length; at += 32_768) {
    text += String.fromCharCode(...bytes.subarray(at, at + 32_768))
  }
  return btoa(text)
}
