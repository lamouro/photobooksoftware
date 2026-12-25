import { type Book, bleedBox } from '@photobook/core'
import {
  applyLook,
  describePage,
  drawPage,
  type PageDrawing,
  type PhotoItem,
} from '@photobook/render'
import { Fonts, type TextLine } from '@photobook/text'
import { getDocument } from 'pdfjs-dist'
import * as pdfjsWorker from 'pdfjs-dist/build/pdf.worker.mjs'

Object.assign(globalThis, { pdfjsWorker })

type Cell = { left: number; top: number; right: number; bottom: number }
type Ink = { amount: number; x: number; y: number }
type Compared = { share: number; ink: { screen: Ink; pdf: Ink }[] }

const visible = 32

const decode = (text: string) => Uint8Array.from(atob(text), (part) => part.charCodeAt(0))

function blankCanvas(width: number, height: number) {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No canvas')
  return context
}

async function describe(book: Book): Promise<{ fonts: Fonts; drawings: PageDrawing[] }> {
  const fonts = new Fonts()
  await fonts.load(book.styles, Object.values(book.stories), async (file) => {
    const reply = await fetch(`/fonts/${file}`)
    if (!reply.ok) throw new Error(`${file} is not in the app`)
    return new Uint8Array(await reply.arrayBuffer())
  })
  return { fonts, drawings: book.pages.map((page) => describePage(book, page, fonts)) }
}

async function readPhotos(photos: Record<string, string>) {
  const bitmaps = await Promise.all(
    Object.entries(photos).map(
      async ([id, bytes]) => [id, await createImageBitmap(new Blob([decode(bytes)]))] as const,
    ),
  )
  const originals = new Map(bitmaps)
  return ({ photoId, look }: PhotoItem) => {
    const original = originals.get(photoId)
    if (!original) return null
    const context = blankCanvas(original.width, original.height)
    context.drawImage(original, 0, 0)
    const image = context.getImageData(0, 0, original.width, original.height)
    applyLook(image.data, 4, look, image.width)
    context.putImageData(image, 0, 0)
    return context.canvas
  }
}

function inkIn(image: ImageData, { left, top, right, bottom }: Cell): Ink {
  let [amount, sumX, sumY] = [0, 0, 0]
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(image.height, bottom); y++) {
    for (let x = Math.max(0, Math.floor(left)); x < Math.min(image.width, right); x++) {
      const ink = 1 - (image.data[(y * image.width + x) * 4 + 1] ?? 255) / 255
      amount += ink
      sumX += ink * x
      sumY += ink * y
    }
  }
  return { amount, x: sumX / amount, y: sumY / amount }
}

function cellsOf({ runs, top }: TextLine, { x, y }: { x: number; y: number }, scale: number) {
  return runs.flatMap((run) =>
    run.glyphs.map((glyph, index): Cell => ({
      left: (glyph.x - x) * scale,
      right: ((run.glyphs[index + 1]?.x ?? run.x + run.width) - x) * scale,
      top: (top - y) * scale,
      bottom: (glyph.y - y) * scale,
    })),
  )
}

export async function compare(
  book: Book,
  pdf: string,
  photos: Record<string, string>,
  scale: number,
  wantInk: boolean,
) {
  const { fonts, drawings } = await describe(book)
  const picture = await readPhotos(photos)
  const file = await getDocument({ data: decode(pdf), disableFontFace: true }).promise
  const compared: Compared[] = []
  const texts: { text: string; x: number; y: number }[][] = []
  for (const [index, drawing] of drawings.entries()) {
    const box = bleedBox(drawing)
    const width = Math.round(box.width * scale)
    const height = Math.round(box.height * scale)
    const screen = blankCanvas(width, height)
    screen.scale(scale, scale)
    screen.translate(-box.x, -box.y)
    drawPage(screen, drawing, { fonts, picture, pixelsPerPoint: scale, editor: false })

    const page = await file.getPage(index + 1)
    const paper = blankCanvas(width, height)
    await page.render({
      canvas: null,
      canvasContext: paper as unknown as CanvasRenderingContext2D,
      viewport: page.getViewport({ scale }),
    }).promise
    const { items } = await page.getTextContent()
    texts.push(
      items.flatMap((item) =>
        'str' in item && item.str.trim()
          ? [
              {
                text: item.str,
                x: Number(item.transform[4]) + box.x,
                y: box.height - Number(item.transform[5]) + box.y,
              },
            ]
          : [],
      ),
    )

    const [a, b] = [screen, paper].map((context) => context.getImageData(0, 0, width, height))
    if (!a || !b) throw new Error('Nothing was drawn')
    let different = 0
    for (let at = 0; at < a.data.length; at += 4) {
      const gap = [0, 1, 2].map((part) =>
        Math.abs((a.data[at + part] ?? 0) - (b.data[at + part] ?? 0)),
      )
      if (Math.max(...gap) > visible) different++
    }
    const lines = drawing.items.flatMap((item) => (item.kind === 'text' ? item.lines : []))
    compared.push({
      share: different / (width * height),
      ink: wantInk
        ? lines
            .flatMap((line) => cellsOf(line, box, scale))
            .map((cell) => ({ screen: inkIn(a, cell), pdf: inkIn(b, cell) }))
        : [],
    })
  }
  return { drawings, compared, texts }
}
