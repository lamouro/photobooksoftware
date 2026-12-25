import type { Crop } from '@photobook/core'
import { type Matrix, move, multiply, turn } from './geometry.ts'

type Size = { width: number; height: number }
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
