import { type Box, type Color, invert, type Matrix, move, multiply } from '@photobook/core'
import {
  type Path,
  type PhotoItem,
  type PrintedItem,
  shadowPicture,
  type TextItem,
} from '@photobook/render'
import type { Fonts } from '@photobook/text'
import sharp, { type Sharp } from 'sharp'
import { bounds, overlap } from '@photobook/render'
import type { Ink, Inks } from './inks.ts'
import { preparePicture, printDensity, type ReadOriginal } from './pictures.ts'

export type Output = { inks: Inks; fonts: Fonts; original: ReadOriginal }
type Pixels = { width: number; height: number; channels: number; data: Uint8Array }
export type Raster = Pixels & { matrix: Matrix; density: number }

const shadowDensity = 2
export const unitSquare = 'M0 0L1 0L1 1L0 1Z'

const outline = (path: Path): string => path.map((step) => step.join(' ')).join('')

export function blankRaster(area: Box, density: number, channels: 3 | 4): Raster {
  const scale = density / 72
  const width = Math.ceil(area.width * scale - 1e-6)
  const height = Math.ceil(area.height * scale - 1e-6)
  const data = new Uint8Array(width * height * channels).fill(channels === 3 ? 255 : 0)
  const matrix = multiply([scale, 0, 0, scale, 0, 0], move(-area.x, -area.y))
  return { width, height, channels, data, matrix, density }
}

export function pictureOf({ width, height, channels, data }: Raster): Sharp {
  const raw = { width, height, channels: 1 } as const
  const [first = Buffer.alloc(0), ...rest] = Array.from({ length: channels }, (_, channel) => {
    const plane = Buffer.alloc(width * height)
    for (let index = 0; index < plane.length; index++) {
      plane[index] = data[index * channels + channel] ?? 0
    }
    return plane
  })
  return sharp(first, { raw, limitInputPixels: false })
    .joinChannel(rest, { raw })
    .toColourspace(channels === 4 ? 'cmyk' : 'srgb')
}

export async function coverage({ width, height, matrix }: Raster, svg: string) {
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g transform="matrix(${matrix.join(' ')})">${svg}</g></svg>`
  return sharp(Buffer.from(picture), { limitInputPixels: false, unlimited: true })
    .extractChannel(3)
    .raw()
    .toBuffer()
}

export function paint({ data, channels }: Raster, mask: Uint8Array, ink: Ink): void {
  const parts = Array.from(
    { length: channels },
    (_, channel) => (ink[channel] ?? ink[0] ?? 0) * 255,
  )
  for (let index = 0; index < mask.length; index++) {
    const share = (mask[index] ?? 0) / 255
    if (!share) continue
    for (let channel = 0; channel < channels; channel++) {
      const at = index * channels + channel
      const under = data[at] ?? 0
      data[at] = Math.round(under + ((parts[channel] ?? 0) - under) * share)
    }
  }
}

function sampler({ width, height, channels, data }: Pixels, edge: 'keep' | 'fade') {
  const at = (column: number, row: number, channel: number) => {
    const inside = column >= 0 && row >= 0 && column < width && row < height
    if (!inside && edge === 'fade') return 0
    const x = Math.min(width - 1, Math.max(0, column))
    const y = Math.min(height - 1, Math.max(0, row))
    return data[(y * width + x) * channels + channel] ?? 0
  }
  return (x: number, y: number, channel: number) => {
    const column = Math.floor(x - 0.5)
    const row = Math.floor(y - 0.5)
    const across = x - 0.5 - column
    const down = y - 0.5 - row
    const above = at(column, row, channel) * (1 - across) + at(column + 1, row, channel) * across
    const below =
      at(column, row + 1, channel) * (1 - across) + at(column + 1, row + 1, channel) * across
    return above * (1 - down) + below * down
  }
}

export function stamp(
  raster: Raster,
  mask: Uint8Array,
  placed: Matrix,
  picture: Pixels,
  { alpha = null, opacity = 1 }: { alpha?: Uint8Array | null; opacity?: number } = {},
): void {
  const { width, channels, data, matrix } = raster
  const size: Matrix = [1 / picture.width, 0, 0, 1 / picture.height, 0, 0]
  const [a, b, c, d, e, f] = invert([matrix, placed, size].reduce(multiply))
  const color = sampler(picture, 'keep')
  const strength = alpha && sampler({ ...picture, channels: 1, data: alpha }, 'keep')
  for (let index = 0; index < mask.length; index++) {
    if (!mask[index]) continue
    const column = (index % width) + 0.5
    const row = Math.floor(index / width) + 0.5
    const x = a * column + c * row + e
    const y = b * column + d * row + f
    const seen = strength ? strength(x, y, 0) / 255 : 1
    const share = ((mask[index] ?? 0) / 255) * opacity * seen
    for (let channel = 0; channel < channels; channel++) {
      const at = index * channels + channel
      const under = data[at] ?? 0
      data[at] = Math.round(under + (color(x, y, channel) - under) * share)
    }
  }
}

function shade(raster: Raster, item: PrintedItem & { kind: 'shadow' }, inks: Inks): void {
  const { width, height, channels, data, matrix } = raster
  const shadow = shadowPicture(item, shadowDensity)
  const { columns, rows, alpha } = shadow
  const step = 1 / shadowDensity
  const [a, , , d, e, f] = invert(multiply(matrix, [step, 0, 0, step, shadow.x, shadow.y]))
  const strength = sampler({ width: columns, height: rows, channels: 1, data: alpha }, 'fade')
  for (let index = 0; index < width * height; index++) {
    const x = a * ((index % width) + 0.5) + e
    const y = d * (Math.floor(index / width) + 0.5) + f
    const share = strength(x, y, 0) / 255
    if (!share) continue
    const at = index * channels
    if (channels === 3) {
      for (let part = at; part < at + 3; part++)
        data[part] = Math.round((data[part] ?? 0) * (1 - share))
      continue
    }
    const [cyan = 0, magenta = 0, yellow = 0, black = 0] = data.subarray(at, at + 4)
    const inked = [cyan, magenta, yellow, black + (255 - black) * share].map((part) => part / 255)
    data.set(
      inks.hold(inked).map((part) => Math.round(part * 255)),
      at,
    )
  }
}

function textShapes(item: TextItem, fonts: Fonts): Map<string, { color: Color; svg: string }> {
  const shapes = new Map<string, { color: Color; svg: string }>()
  const add = (color: Color, svg: string) => {
    const key = JSON.stringify(color)
    shapes.set(key, { color, svg: (shapes.get(key)?.svg ?? '') + svg })
  }
  for (const line of item.lines.filter(({ fits }) => fits)) {
    for (const { x, y, width, thickness, color } of line.underlines) {
      add(color, `<rect x="${x}" y="${y - thickness / 2}" width="${width}" height="${thickness}"/>`)
    }
    for (const run of line.runs) {
      const font = fonts.font(run.face)
      const scale = run.size / font.unitsPerEm
      for (const { id, x, y } of run.glyphs) {
        const place = `matrix(${scale} 0 0 ${-scale} ${x} ${y})`
        add(run.color, `<path transform="${place}" d="${font.getGlyph(id).path.toSVG()}"/>`)
      }
    }
  }
  return shapes
}

export function itemBounds(item: PrintedItem): Box {
  if (item.kind === 'photo') return bounds(item.clip, item.matrix)
  if (item.kind === 'shadow') return shadowBounds(item)
  if (item.kind === 'shape') {
    const { x, y, width, height } = bounds(item.path, item.matrix)
    const edge = (item.stroke?.width ?? 0) / 2
    return { x: x - edge, y: y - edge, width: width + 2 * edge, height: height + 2 * edge }
  }
  const { width, height } = item.frame
  const reach = Math.max(0, ...item.lines.flatMap(({ runs }) => runs.map(({ size }) => size)))
  return bounds(
    [
      ['M', -reach, -reach],
      ['L', width + reach, -reach],
      ['L', width + reach, height + reach],
      ['L', -reach, height + reach],
    ],
    item.matrix,
  )
}

function shadowBounds(item: PrintedItem & { kind: 'shadow' }): Box {
  const { x, y, width, height } = bounds(item.path, item.matrix)
  const reach = item.spread * 3
  return {
    x: x + item.dx - reach,
    y: y + item.dy - reach,
    width: width + 2 * reach,
    height: height + 2 * reach,
  }
}

type Size = { width: number; height: number }

const fit = (x: number, y: number, most: number) =>
  Math.min(most, Math.max(1, Math.round(Math.hypot(x, y))))

export function pixelsIn([a, b, c, d]: Matrix, most: Size): Size {
  return { width: fit(a, b, most.width), height: fit(c, d, most.height) }
}

export function resizeInks(bytes: Buffer, size: Size, channels: number): Promise<Buffer> {
  const picture = sharp(bytes, { limitInputPixels: false }).resize({ ...size, fit: 'fill' })
  return (channels === 4 ? picture.pipelineColourspace('cmyk').toColourspace('cmyk') : picture)
    .raw()
    .toBuffer()
}

async function drawPhoto(raster: Raster, item: PhotoItem, output: Output): Promise<void> {
  const { inks, original } = output
  const { matrix, picture: placed, clip, opacity } = item
  const isRough = raster.channels === 4 && raster.density < printDensity
  const density = isRough ? printDensity : raster.density
  const picture = await preparePicture(await original(item.photoId), item, density)
  if (!picture) return
  const { part, image, alpha } = picture
  const fine = { width: picture.width, height: picture.height }
  const cut: Matrix = [part.width, 0, 0, part.height, part.x, part.y]
  const upright = [matrix, placed, cut].reduce(multiply)
  const size = isRough ? pixelsIn(multiply(raster.matrix, upright), fine) : fine
  const inked = inks.apply(image)
  const data = isRough
    ? await resizeInks(await inked.jpeg({ quality: 100 }).toBuffer(), size, raster.channels)
    : await inked.raw().toBuffer()
  const seeThrough =
    alpha && isRough
      ? await sharp(alpha, { raw: { ...fine, channels: 1 } })
          .resize({ ...size, fit: 'fill' })
          .extractChannel(0)
          .raw()
          .toBuffer()
      : alpha
  const edge = `<clipPath id="picture"><path transform="matrix(${placed.join(' ')})" d="${unitSquare}"/></clipPath>`
  const shape = `<path clip-path="url(#picture)" d="${outline(clip)}"/>`
  const mask = await coverage(
    raster,
    `${edge}<g transform="matrix(${matrix.join(' ')})">${shape}</g>`,
  )
  stamp(
    raster,
    mask,
    upright,
    { ...size, channels: raster.channels, data },
    { alpha: seeThrough, opacity },
  )
}

export async function drawItems(
  raster: Raster,
  area: Box,
  items: PrintedItem[],
  output: Output,
): Promise<void> {
  const { inks, fonts } = output
  for (const item of items.filter((each) => overlap(itemBounds(each), area))) {
    const placed = (svg: string) => `<g transform="matrix(${item.matrix.join(' ')})">${svg}</g>`
    switch (item.kind) {
      case 'shadow':
        shade(raster, item, inks)
        break
      case 'photo':
        await drawPhoto(raster, item, output)
        break
      case 'text':
        for (const { color, svg } of textShapes(item, fonts).values()) {
          paint(raster, await coverage(raster, placed(svg)), inks.line(color))
        }
        break
      case 'shape': {
        const { path, fill, stroke } = item
        const d = outline(path)
        if (fill) {
          const ink = inks.area(fill, bounds(path, item.matrix))
          paint(raster, await coverage(raster, placed(`<path d="${d}"/>`)), ink)
        }
        if (stroke) {
          const line = `<path d="${d}" fill="none" stroke="#000" stroke-width="${stroke.width}"/>`
          paint(raster, await coverage(raster, placed(line)), inks.line(stroke.color))
        }
      }
    }
  }
}
