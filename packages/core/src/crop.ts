import type { BookSpec, Box, Crop, Point } from './book.ts'
import { apply, invert, type Matrix, move, multiply, turn } from './matrix.ts'

export type Size = { width: number; height: number }
export type PlacedPhoto = { picture: Matrix; x: number; y: number; scale: number }

const keepInside = (value: number, size: number, half: number) =>
  size < 2 * half ? size / 2 : Math.min(Math.max(value, half), size - half)

export function placePhoto(photo: Size, frame: Size, crop: Crop): PlacedPhoto {
  const angle = (crop.angle * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))]
  const sideways = crop.quarterTurns % 2 === 1
  const [width, height] = sideways ? [photo.height, photo.width] : [photo.width, photo.height]
  const across = frame.width * cos + frame.height * sin
  const down = frame.width * sin + frame.height * cos
  const fitted =
    crop.fit === 'cover'
      ? Math.max(across / width, down / height)
      : Math.min(
          frame.width / (width * cos + height * sin),
          frame.height / (width * sin + height * cos),
        )
  const scale = fitted * Math.min(Math.max(crop.zoom, 1), 4)
  const [halfX, halfY] = sideways ? [down, across] : [across, down]
  const x = keepInside(crop.x * photo.width, photo.width, halfX / 2 / scale)
  const y = keepInside(crop.y * photo.height, photo.height, halfY / 2 / scale)
  const picture = [
    move(frame.width / 2, frame.height / 2),
    turn(crop.angle),
    [crop.flipX ? -scale : scale, 0, 0, crop.flipY ? -scale : scale, 0, 0] satisfies Matrix,
    turn(crop.quarterTurns * 90),
    move(-x, -y),
    [photo.width, 0, 0, photo.height, 0, 0] satisfies Matrix,
  ].reduce(multiply)
  return { picture, x: x / photo.width, y: y / photo.height, scale }
}

export const plainCrop: Crop = {
  x: 0.5,
  y: 0.5,
  zoom: 1,
  angle: 0,
  quarterTurns: 0,
  flipX: false,
  flipY: false,
  fit: 'cover',
}

export function partCrop(photo: Size, whole: Box, part: Box, crop: Crop): Crop {
  const { x, y, scale } = placePhoto(photo, whole, crop)
  const least = Math.max(part.width / photo.width, part.height / photo.height)
  const across = part.x + part.width / 2 - whole.x - whole.width / 2
  const down = part.y + part.height / 2 - whole.y - whole.height / 2
  return {
    ...crop,
    x: x + across / scale / photo.width,
    y: y + down / scale / photo.height,
    zoom: Math.min(4, Math.max(1, scale / least)),
  }
}

const settled = (photo: Size, frame: Size, crop: Crop): Crop => {
  const { x, y } = placePhoto(photo, frame, crop)
  return { ...crop, x, y }
}

export function wholeCrop(photo: Size, whole: Box, part: Box, crop: Crop): Crop {
  const { x, y, scale } = placePhoto(photo, part, crop)
  const least = Math.max(whole.width / photo.width, whole.height / photo.height)
  const across = part.x + part.width / 2 - whole.x - whole.width / 2
  const down = part.y + part.height / 2 - whole.y - whole.height / 2
  return {
    ...crop,
    x: x - across / scale / photo.width,
    y: y - down / scale / photo.height,
    zoom: Math.min(4, Math.max(1, scale / least)),
  }
}

export function panCrop(photo: Size, frame: Size, crop: Crop, by: Point): Crop {
  const placed = placePhoto(photo, frame, crop)
  const [a, b, c, d] = placed.picture
  const moved = apply(invert([a, b, c, d, 0, 0]), by)
  return settled(photo, frame, { ...crop, x: placed.x - moved.x, y: placed.y - moved.y })
}

export const zoomCrop = (photo: Size, frame: Size, crop: Crop, zoom: number): Crop =>
  settled(photo, frame, { ...crop, zoom: Math.min(4, Math.max(1, zoom)) })

export const straightenCrop = (photo: Size, frame: Size, crop: Crop, angle: number): Crop =>
  settled(photo, frame, { ...crop, angle })

export function turnCrop(crop: Crop, turns: 1 | -1): Crop {
  const seen = crop.flipX === crop.flipY ? turns : -turns
  return { ...crop, quarterTurns: ((crop.quarterTurns + seen + 4) % 4) as Crop['quarterTurns'] }
}

export const flipCrop = (crop: Crop, way: 'across' | 'down'): Crop => ({
  ...crop,
  angle: -crop.angle || 0,
  ...(way === 'across' ? { flipX: !crop.flipX } : { flipY: !crop.flipY }),
})

export type PrintQuality = { dpi: number; level: 'good' | 'fair' | 'poor' }

export type DensityLimits = { good: number; poor: number }

const bookDensity: DensityLimits = { good: 200, poor: 150 }
const nearWall: DensityLimits = { good: 150, poor: 150 }
const farWall: DensityLimits = { good: 150, poor: 100 }
const farFrom = 16 * 20 * 72 * 72

export const densityLimits = ({ size, trim }: Pick<BookSpec, 'size' | 'trim'>): DensityLimits =>
  size !== 'wall' ? bookDensity : trim.width * trim.height > farFrom + 1 ? farWall : nearWall

export function printQuality(
  photo: Size,
  frame: Size,
  crop: Crop,
  { good, poor } = bookDensity,
): PrintQuality {
  const dpi = Math.floor(72 / placePhoto(photo, frame, crop).scale + 1e-9)
  return { dpi, level: dpi < poor ? 'poor' : dpi < good ? 'fair' : 'good' }
}

export function photoPart(photo: Size, frame: Size & { angle: number }, crop: Crop, part: Box) {
  const { picture } = placePhoto(photo, frame, crop)
  return [
    { x: part.x, y: part.y },
    { x: part.x + part.width, y: part.y },
    { x: part.x + part.width, y: part.y + part.height },
    { x: part.x, y: part.y + part.height },
  ].map((point) => apply(picture, point))
}
