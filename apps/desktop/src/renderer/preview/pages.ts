import { type Book, type Box, coverGeometry, type Id, type Page, spreadsOf } from '@photobook/core'
import {
  applyLook,
  applyProof,
  changesPixels,
  describePage,
  drawPage,
  type PageDrawing,
  type PhotoItem,
  printedItems,
  type ProofTable,
} from '@photobook/render'
import { photoAddress } from '../book/address.ts'
import { fonts, loadFonts } from '../fonts.ts'
import { newCanvas } from '../check/drawing.ts'

type Part = { page: Page; cut: Box; x: number }
export type View = {
  kind: 'front' | 'spread' | 'back' | 'cover'
  numbers: number[]
  width: number
  height: number
  parts: Part[]
}

export type Size = { width: number; height: number }

const mostPictures = 24

export function viewsOf(book: Book): View[] {
  const { width, height } = book.spec.trim
  const [piece] = book.pages
  if (book.wall && piece) {
    const cut = { x: 0, y: 0, width, height }
    return [{ kind: 'spread', numbers: [1], width, height, parts: [{ page: piece, cut, x: 0 }] }]
  }
  const { panels } = coverGeometry(book)
  const cover = (kind: 'front' | 'back', from: Box, to: Box): View => {
    const cut = { ...from, width: to.x + to.width - from.x }
    const { width: across, height: down } = cut
    return {
      kind,
      numbers: [],
      width: across,
      height: down,
      parts: [{ page: book.cover, cut, x: 0 }],
    }
  }
  const spreads = spreadsOf(book).map((spread): View => {
    const parts = [spread.left, spread.right].flatMap((page, side) =>
      page ? [{ page, cut: { x: 0, y: 0, width, height }, x: side * width }] : [],
    )
    const numbers = parts.flatMap(({ page }) => (page.kind === 'page' ? [page.order + 1] : []))
    return { kind: 'spread', numbers, width: 2 * width, height, parts }
  })
  return [
    cover('front', panels.spine, panels.front),
    ...spreads,
    cover('back', panels.back, panels.back),
  ]
}

export function wholeCover(book: Book): View {
  const { width, height } = coverGeometry(book).sheet.trim
  const cut = { x: 0, y: 0, width, height }
  return { kind: 'cover', numbers: [], width, height, parts: [{ page: book.cover, cut, x: 0 }] }
}

export class PagePainter {
  readonly #sessionId: Id
  readonly #pictures = new Map<string, Promise<ImageBitmap | OffscreenCanvas | null>>()

  constructor(sessionId: Id) {
    this.#sessionId = sessionId
  }

  async #read(address: string, { look }: PhotoItem) {
    const reply = await fetch(address)
    if (!reply.ok) return null
    const picture = await createImageBitmap(await reply.blob())
    if (!changesPixels(look)) return picture
    const { canvas, context } = newCanvas(picture.width, picture.height)
    context.drawImage(picture, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    applyLook(pixels.data, 4, look, pixels.width)
    context.putImageData(pixels, 0, 0)
    return canvas
  }

  #picture(book: Book, item: PhotoItem) {
    const photo = book.photos[item.photoId]
    if (!photo) return null
    const address = photoAddress(this.#sessionId, photo, 'preview')
    const key = `${address} ${JSON.stringify(item.look)}`
    const found = this.#pictures.get(key) ?? this.#read(address, item).catch(() => null)
    this.#pictures.delete(key)
    this.#pictures.set(key, found)
    const [oldest] = this.#pictures.keys()
    if (this.#pictures.size > mostPictures && oldest) this.#pictures.delete(oldest)
    return found
  }

  async #picturesOn(book: Book, drawing: PageDrawing) {
    const photos = printedItems(drawing).filter((item) => item.kind === 'photo')
    return new Map(
      await Promise.all(
        photos.map(async (item) => [item, await this.#picture(book, item)] as const),
      ),
    )
  }

  async paint(
    book: Book,
    view: View,
    size: Size,
    colors: ProofTable | null,
  ): Promise<OffscreenCanvas> {
    await loadFonts(book)
    const scale = size.width / view.width
    const { canvas, context } = newCanvas(size.width, size.height)
    for (const { page, cut, x } of view.parts) {
      const sheet = page.kind === 'cover' ? [coverGeometry(book).sheet] : []
      const drawing = describePage(book, page, fonts, ...sheet)
      const pictures = await this.#picturesOn(book, drawing)
      context.save()
      context.scale(scale, scale)
      context.translate(x - cut.x, -cut.y)
      context.beginPath()
      context.rect(cut.x, cut.y, cut.width, cut.height)
      context.clip()
      drawPage(context, drawing, {
        fonts,
        picture: (item) => pictures.get(item) ?? null,
        pixelsPerPoint: scale,
        editor: false,
      })
      context.restore()
    }
    if (colors) {
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      applyProof(pixels.data, colors)
      context.putImageData(pixels, 0, 0)
    }
    return canvas
  }
}
