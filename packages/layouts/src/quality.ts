import type { Book, Id, Photo } from '@photobook/core'

export type PhotoStack = { best: Id; photoIds: Id[] }

const blurLimit = { least: 0.5, usual: 0.58, most: 0.64 }
const shareOfUsual = 0.78
const fewestToCompare = 8
const twoMinutes = 120_000
const mostBitsApart = 6
const similarBits = 14

const byText = (a: string, b: string) => (a < b ? -1 : Number(a > b))
const kindOf = ({ width, height }: Photo) => Math.max(width, height) * Math.min(width, height)

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

export function blurryPhotos(photos: Photo[]): Set<Id> {
  const groups = Map.groupBy(
    photos.filter(({ analysis }) => analysis),
    kindOf,
  )
  return new Set(
    [...groups.values()].flatMap((group) => {
      const values = group.map(({ analysis }) => analysis?.sharpness ?? 1)
      const limit =
        group.length < fewestToCompare
          ? blurLimit.usual
          : Math.min(blurLimit.most, Math.max(blurLimit.least, median(values) * shareOfUsual))
      return group.filter((_, index) => (values[index] ?? 1) < limit).map(({ id }) => id)
    }),
  )
}

export function bitsApart(a: string, b: string): number {
  if (!a || a.length !== b.length) return Infinity
  let count = 0
  for (let index = 0; index < a.length; index += 8) {
    let bits =
      Number.parseInt(a.slice(index, index + 8), 16) ^
      Number.parseInt(b.slice(index, index + 8), 16)
    for (; bits; bits &= bits - 1) count++
  }
  return count
}

export const timeOf = ({ takenAt }: Photo): number | null => {
  const time = Date.parse(`${takenAt?.slice(0, 19)}Z`)
  return Number.isNaN(time) ? null : time
}

function exposure(brightness: number): number {
  return Math.max(0, 1 - Math.max(0, Math.abs(brightness - 0.48) - 0.12) / 0.36)
}

const share = { stars: 10, ai: 0.35, own: 0.15 }
const usualAiScore = 50
const stars = ({ favorite, rating }: Photo) => (favorite ? 5 : rating)

const worth = { sharp: 20, faces: 15, light: 15, large: 10 }

export function measures({ analysis, width, height }: Photo): Record<keyof typeof worth, number> {
  return {
    sharp: Math.min(1, analysis?.sharpness ?? 0.5),
    faces: analysis?.faces.length ? 1 : 0,
    light: analysis ? exposure(analysis.brightness) : 0.5,
    large: Math.min(1, (width * height) / 12_000_000),
  }
}

export function scorePhotos(photos: Photo[]): Map<Id, number> {
  const isRated = photos.some((photo) => stars(photo) > 0)
  const isLookedAt = photos.some(({ aiScore }) => aiScore)
  return new Map(
    photos.map((photo) => {
      const { sharp, faces, light, large } = measures(photo)
      const rest =
        sharp * worth.sharp + faces * worth.faces + light * worth.light + large * worth.large
      const own = (rest * 100) / 60
      if (!isLookedAt) return [photo.id, isRated ? 8 * stars(photo) + rest : own]
      const looked = share.ai * (photo.aiScore?.score ?? (own + usualAiScore) / 2) + share.own * own
      return [photo.id, isRated ? share.stars * stars(photo) + looked : 2 * looked]
    }),
  )
}

export function photoStacks(photos: Photo[]): PhotoStack[] {
  const timed = photos
    .flatMap((photo) => {
      const time = timeOf(photo)
      return time === null || !photo.analysis?.lookalike ? [] : [{ photo, time }]
    })
    .toSorted((a, b) => a.time - b.time || byText(a.photo.id, b.photo.id))
  const stackOf = new Map<Id, Photo[]>()
  for (const [index, { photo, time }] of timed.entries()) {
    const own = stackOf.get(photo.id) ?? [photo]
    stackOf.set(photo.id, own)
    for (let next = index + 1; next < timed.length; next++) {
      const other = timed[next]
      if (!other || other.time - time > twoMinutes) break
      const [a, b] = [photo.analysis?.lookalike ?? '', other.photo.analysis?.lookalike ?? '']
      const theirs = stackOf.get(other.photo.id) ?? [other.photo]
      if (theirs === own || bitsApart(a, b) > mostBitsApart) continue
      own.push(...theirs)
      for (const { id } of theirs) stackOf.set(id, own)
    }
  }
  const scores = scorePhotos(photos.map(({ aiScore: _aiScore, ...photo }) => photo))
  const scoreOf = (id: Id) => scores.get(id) ?? 0
  return [...new Set(stackOf.values())]
    .filter((stack) => stack.length > 1)
    .map((stack) => {
      const photoIds = stack.map(({ id }) => id)
      return { photoIds, best: photoIds.reduce((a, b) => (scoreOf(b) > scoreOf(a) ? b : a)) }
    })
}

export function poorPhotos(photos: Photo[]): { blurry: Set<Id>; spare: Set<Id> } {
  const blurry = blurryPhotos(photos)
  const stacks = photoStacks(photos.filter(({ id }) => !blurry.has(id)))
  const spare = stacks.flatMap(({ photoIds, best }) => photoIds.filter((id) => id !== best))
  return { blurry, spare: new Set(spare) }
}

export function similarPhotos(book: Book, photoId: Id): Id[] {
  const wanted = book.photos[photoId]?.analysis?.lookalike ?? ''
  return Object.values(book.photos)
    .filter(({ id }) => id !== photoId)
    .map(({ id, analysis }) => ({ id, bits: bitsApart(wanted, analysis?.lookalike ?? '') }))
    .filter(({ bits }) => bits <= similarBits)
    .toSorted((a, b) => a.bits - b.bits || byText(a.id, b.id))
    .map(({ id }) => id)
}
