import type { Id, Photo } from '@photobook/core'
import { measures, poorPhotos, scorePhotos } from './quality.ts'

export type PickReason =
  | 'favorite'
  | 'stars'
  | 'looked'
  | 'faces'
  | 'sharp'
  | 'light'
  | 'best'
  | 'soft'
  | 'dim'
  | 'small'
  | 'lower'
  | 'blurry'
  | 'duplicate'
export type Weighed = { photo: Photo; reason: PickReason }
export type Pick = { picked: Weighed[]; left: Weighed[] }

const strong = 0.8
const weak = 0.5

function reasonFor(photo: Photo, isPicked: boolean): PickReason {
  if (photo.favorite) return 'favorite'
  if (photo.rating) return 'stars'
  if (photo.aiScore) return 'looked'
  const { sharp, faces, light, large } = measures(photo)
  if (isPicked) {
    if (faces) return 'faces'
    if (photo.analysis && sharp >= strong) return 'sharp'
    return photo.analysis && light >= strong ? 'light' : 'best'
  }
  if (sharp < weak) return 'soft'
  if (light < weak) return 'dim'
  return large < weak ? 'small' : 'lower'
}

const weigh = (photos: Photo[], isPicked: boolean): Weighed[] =>
  photos.map((photo) => ({ photo, reason: reasonFor(photo, isPicked) }))

function sift(photos: Photo[]) {
  const shown = photos.filter(({ hidden }) => !hidden)
  const { blurry, spare } = poorPhotos(shown)
  return {
    shown,
    blurry,
    spare,
    usable: shown.filter(({ id }) => !blurry.has(id) && !spare.has(id)),
  }
}

export const unscored = (photos: Photo[]): Id[] =>
  sift(photos).usable.flatMap(({ id, aiScore, aiTried }) => (aiScore || aiTried ? [] : [id]))

export const usablePhotos = (photos: Photo[]): number => sift(photos).usable.length

export function pickPhotos(photos: Photo[], amount: number): Pick {
  const { shown, blurry, spare, usable } = sift(photos)
  const scores = scorePhotos(usable)
  const ranked = usable.toSorted((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
  const poor = shown.flatMap((photo): Weighed[] => {
    if (blurry.has(photo.id)) return [{ photo, reason: 'blurry' }]
    return spare.has(photo.id) ? [{ photo, reason: 'duplicate' }] : []
  })
  return {
    picked: weigh(ranked.slice(0, amount), true),
    left: [...weigh(ranked.slice(amount), false), ...poor],
  }
}
