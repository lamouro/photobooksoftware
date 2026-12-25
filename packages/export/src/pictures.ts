import { type Box, invert, multiply } from '@photobook/core'
import { applyLook, changesPixels, type PhotoItem } from '@photobook/render'
import { openPicture } from '@photobook/photos/picture'
import sharp, { type Sharp } from 'sharp'
import { bounds, overlap } from '@photobook/render'

export type Original = { bytes: Buffer; width: number; height: number }
export type ReadOriginal = (photoId: string) => Promise<Original>
export type Picture = {
  part: Box
  width: number
  height: number
  image: Sharp
  alpha: Uint8Array | null
}

export const printDensity = 300
const whole: Box = { x: 0, y: 0, width: 1, height: 1 }
const nearly = 1e-6

function split(pixels: Buffer): { colors: Buffer; alpha: Uint8Array | null } {
  const colors = Buffer.alloc((pixels.length / 4) * 3)
  const alpha = new Uint8Array(pixels.length / 4)
  for (let index = 0; index < alpha.length; index++) {
    pixels.copy(colors, index * 3, index * 4, index * 4 + 3)
    alpha[index] = pixels[index * 4 + 3] ?? 255
  }
  return { colors, alpha: alpha.every((value) => value === 255) ? null : alpha }
}

export async function preparePicture(
  { bytes, width, height }: Original,
  item: Pick<PhotoItem, 'matrix' | 'picture' | 'look'> & { clip?: PhotoItem['clip'] },
  density = printDensity,
): Promise<Picture | null> {
  const seen = item.clip ? overlap(bounds(item.clip, invert(item.picture)), whole) : whole
  if (!seen) return null
  const left = Math.floor(seen.x * width + nearly)
  const top = Math.floor(seen.y * height + nearly)
  const columns = Math.min(width, Math.ceil((seen.x + seen.width) * width - nearly)) - left
  const rows = Math.min(height, Math.ceil((seen.y + seen.height) * height - nearly)) - top
  const [a, b, c, d] = multiply(item.matrix, item.picture)
  const part = { x: left / width, y: top / height, width: columns / width, height: rows / height }
  const fit = (pixels: number, points: number) =>
    Math.max(1, Math.min(pixels, Math.floor((points / 72) * density + nearly)))
  const size = {
    width: fit(columns, part.width * Math.hypot(a, b)),
    height: fit(rows, part.height * Math.hypot(c, d)),
  }
  const cut = (picture: Sharp) =>
    picture.extract({ left, top, width: columns, height: rows }).resize({ ...size, fit: 'fill' })
  const inOwnColors = await openPicture(bytes, true)
  const { hasAlpha } = await inOwnColors.metadata()
  if (!hasAlpha && !changesPixels(item.look)) {
    return { part, ...size, image: cut(inOwnColors), alpha: null }
  }
  const pixels = await cut(await openPicture(bytes))
    .ensureAlpha()
    .toColourspace('srgb')
    .raw({ depth: 'uchar' })
    .toBuffer()
  const { colors, alpha } = split(pixels)
  applyLook(colors, 3, item.look, size.width)
  return { part, ...size, image: sharp(colors, { raw: { ...size, channels: 3 } }), alpha }
}
