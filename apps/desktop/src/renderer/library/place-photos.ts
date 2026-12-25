import type { Photo } from '@photobook/core'

export type Place = { x: number; y: number; width: number; height: number }

export const gap = 8
const narrowest = 0.6
const widest = 2.4

export function placePhotos(
  photos: Pick<Photo, 'width' | 'height'>[],
  height: number,
  across: number,
): Place[] {
  let [x, y] = [0, 0]
  return photos.map((photo) => {
    const shape = Math.min(widest, Math.max(narrowest, photo.width / photo.height))
    const width = Math.round(height * shape)
    if (x && x + width > across) [x, y] = [0, y + height + gap]
    const place = { x, y, width, height }
    x += width + gap
    return place
  })
}
