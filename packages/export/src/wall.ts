import { type Book, type Box, type Matrix, multiply, pageSheet, wallSheet } from '@photobook/core'
import { describePage, type PageDrawing, printedItems, rectangle } from '@photobook/render'
import type { Fonts } from '@photobook/text'
import { join } from 'node:path'
import type { Inks } from './inks.ts'
import type { Leaf, Leaves, Part } from './leaves.ts'
import { blankRaster, drawItems, type Output, pictureOf, type Raster } from './raster.ts'

const seam = 0.5
const finest = 300
const coarsest = 150
const mostPixels = 60_000_000

type Band = { from: number; to: number; scale: 1 | -1; shift: number }

const bandsOf = (size: number, reach: number): Band[] => [
  { from: -reach, to: seam, scale: -1, shift: 0 },
  { from: size - seam, to: size + reach, scale: -1, shift: 2 * size },
  { from: 0, to: size, scale: 1, shift: 0 },
]

function placedIn(drawing: PageDrawing, across: Band, down: Band): PageDrawing {
  const turn: Matrix = [across.scale, 0, 0, down.scale, across.shift, down.shift]
  return {
    ...drawing,
    items: printedItems(drawing).map((item) => {
      const matrix = multiply(turn, item.matrix)
      return item.kind === 'shadow'
        ? { ...item, matrix, dx: item.dx * across.scale, dy: item.dy * down.scale }
        : { ...item, matrix }
    }),
  }
}

function drawingsOf(book: Book, fonts: Fonts): { drawing: PageDrawing; area: Box }[] {
  const { wall } = book
  const [page] = book.pages
  if (!wall || !page) throw new Error('This is not wall art')
  const drawing = describePage(book, page, fonts, pageSheet(book, page))
  const { trim, bleed } = wallSheet(book, wall)
  const reach = bleed.left
  const front = { x: 0, y: 0, ...trim }
  const whole = {
    x: 0 - reach,
    y: 0 - reach,
    width: trim.width + 2 * reach,
    height: trim.height + 2 * reach,
  }
  if (wall.edge === 'wrap' || wall.edge === 'none') return [{ drawing, area: whole }]
  if (wall.edge === 'color') {
    const matrix: Matrix = [1, 0, 0, 1, 0, 0]
    const path = rectangle(whole)
    const paint = { kind: 'shape' as const, objectId: null, matrix, path, stroke: null }
    const edges = { ...drawing, items: [{ ...paint, fill: wall.color }] }
    return [
      { drawing: edges, area: whole },
      { drawing, area: front },
    ]
  }
  return bandsOf(trim.height, reach).flatMap((down) =>
    bandsOf(trim.width, reach).map((across) => ({
      drawing: placedIn(drawing, across, down),
      area: {
        x: across.from,
        y: down.from,
        width: across.to - across.from,
        height: down.to - down.from,
      },
    })),
  )
}

export function wallLeaves(book: Book, fonts: Fonts): Leaves {
  const { trim, bleed } = wallSheet(book, book.wall!)
  const { left: x, top: y } = bleed
  const bleedArea = { x: 0, y: 0, width: trim.width + 2 * x, height: trim.height + 2 * y }
  const leaf: Leaf = {
    width: bleedArea.width,
    height: bleedArea.height,
    trim: { x, y, ...trim },
    bleed: bleedArea,
    marks: false,
    parts: drawingsOf(book, fonts).map((part): Part => ({ ...part, x, y })),
  }
  return { count: 1, at: () => leaf }
}

function copyInto(sheet: Raster, part: Raster, left: number, top: number): void {
  const { channels } = sheet
  const columns = Math.min(part.width, sheet.width - left)
  for (let row = 0; row < Math.min(part.height, sheet.height - top); row++) {
    const from = row * part.width * channels
    const to = ((row + top) * sheet.width + left) * channels
    sheet.data.set(part.data.subarray(from, from + columns * channels), to)
  }
}

type WallJob = {
  folder: string
  name: string
  format: 'jpg' | 'tiff'
  leaves: Leaves
  output: Output
  finish: Inks
}

export async function writeWallPicture(job: WallJob): Promise<string> {
  const { folder, name, format, leaves, output, finish } = job
  const { width, height, parts } = leaves.at(0)
  const affordable = Math.floor(72 * Math.sqrt(mostPixels / (width * height)))
  const density = Math.min(finest, Math.max(coarsest, affordable))
  const sheet = blankRaster({ x: 0, y: 0, width, height }, density, output.inks.channels)
  const pixels = (points: number) => Math.round((points * density) / 72)
  for (const { drawing, area, x, y } of parts) {
    const raster = blankRaster(area, density, output.inks.channels)
    await drawItems(raster, area, printedItems(drawing), output)
    copyInto(sheet, raster, pixels(x + area.x), pixels(y + area.y))
  }
  const file = `${name}.${format}`
  const picture = finish.attach(pictureOf(sheet).withMetadata({ density }))
  await (
    format === 'jpg'
      ? picture.jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
      : picture.tiff({
          compression: 'lzw',
          predictor: 'horizontal',
          xres: density / 25.4,
          yres: density / 25.4,
        })
  ).toFile(join(folder, file))
  return file
}
