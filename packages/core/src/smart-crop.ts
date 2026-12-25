import type { Book, Box, Crop, Photo } from './book.ts'
import { around } from './boxes.ts'
import { photoPart, placePhoto, plainCrop, type Size } from './crop.ts'
import { toPoints } from './units.ts'

export type Band = { x: number; width: number }
type Span = { from: number; to: number; weight: number }
type Window = { size: number; wanted: number; band?: { from: number; to: number } | null }

export const bindingLoss = toPoints(0.25, 'in')
const edgeShare = 0.05
const nearly = 1e-6

export const foldIn = ({ spec }: Book, { x, width }: Band): Band | null =>
  spec.cover === 'layflat' || x >= 0 || x + width <= 0
    ? null
    : { x: -x - bindingLoss, width: 2 * bindingLoss }

export function countLostFaces(
  photo: Photo,
  frame: Size,
  crop: Crop,
  fold: Band | null = null,
): number {
  const lost = (photo.analysis?.faces ?? []).filter((face) => {
    const box = around(photoPart(photo, { ...frame, angle: 0 }, crop, face))
    const isCut =
      box.x < -nearly ||
      box.y < -nearly ||
      box.x + box.width > frame.width + nearly ||
      box.y + box.height > frame.height + nearly
    const isFolded =
      fold !== null && box.x < fold.x + fold.width - nearly && box.x + box.width > fold.x + nearly
    return isCut || isFolded
  })
  return lost.length
}

function slide(spans: Span[], { size, wanted, band }: Window): number {
  const inside = (start: number) => Math.min(Math.max(start, 0), 1 - size)
  if (size >= 1 - nearly) return 0.5
  const ideal = inside(wanted - size / 2)
  const margin = size * edgeShare
  const starts = spans.flatMap(({ from, to }) => [
    from,
    from - margin,
    to - size,
    to + margin - size,
    ...(band ? [to - band.from * size, from - band.to * size] : []),
  ])
  const cost = (start: number) =>
    spans.reduce(
      (sum, { from, to, weight }) => {
        const end = start + size
        const isCut = from < start - nearly || to > end + nearly
        const isFolded =
          band && from < start + band.to * size - nearly && to > start + band.from * size + nearly
        const isNear = from < start + margin - nearly || to > end - margin + nearly
        return sum + weight * ((isCut ? 1000 : 0) + (isFolded ? 30 : 0) + (isNear ? 1 : 0))
      },
      Math.abs(start - ideal) / 1000,
    )
  const best = [ideal, ...starts.map(inside)].reduce((a, b) => (cost(b) < cost(a) ? b : a))
  return best + size / 2
}

function aim(photo: Photo, frame: Size, crop: Crop, fold: Band | null): Crop {
  const faces = photo.analysis?.faces ?? []
  const { scale } = placePhoto(photo, frame, crop)
  const isSideways = crop.quarterTurns % 2 === 1
  const [across, down] = isSideways ? [frame.height, frame.width] : [frame.width, frame.height]
  const largest = Math.max(...faces.map(({ width, height }) => width * height))
  const spans = (start: 'x' | 'y', size: 'width' | 'height') =>
    faces.map((face) => ({
      from: face[start],
      to: face[start] + face[size],
      weight: 0.1 + (face.width * face.height) / largest,
    }))
  const isMirrored = crop.flipX !== (crop.quarterTurns === 2)
  const start = fold && (isMirrored ? frame.width - fold.x - fold.width : fold.x)
  const band =
    fold && start !== null && !isSideways
      ? { from: start / frame.width, to: (start + fold.width) / frame.width }
      : null
  return {
    ...crop,
    x: slide(spans('x', 'width'), { size: across / scale / photo.width, wanted: crop.x, band }),
    y: slide(spans('y', 'height'), { size: down / scale / photo.height, wanted: crop.y }),
  }
}

const middleOf = (boxes: Box[]) => {
  const { x, y, width, height } = around(
    boxes.flatMap((box) => [box, { x: box.x + box.width, y: box.y + box.height }]),
  )
  return { x: x + width / 2, y: y + height / 2 }
}

export function smartCrop(photo: Photo, frame: Size, fold: Band | null = null): Crop {
  const { faces = [], detail } = photo.analysis ?? {}
  const middle = faces.length ? middleOf(faces) : detail
  return aim(photo, frame, { ...plainCrop, ...middle }, fold)
}

export function keepFaces(photo: Photo, frame: Size, crop: Crop, fold: Band | null = null): Crop {
  if (crop.fit === 'whole' || crop.angle || !countLostFaces(photo, frame, crop, fold)) return crop
  return aim(photo, frame, crop, fold)
}
