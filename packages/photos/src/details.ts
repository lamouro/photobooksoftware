import type { Photo } from '@photobook/core'
import { parse, sidecar } from 'exifr/dist/full.esm.mjs'
import sharp from 'sharp'
import { dateInPhoto } from './dates.ts'
import type { Source } from './picture.ts'
import { tiffParts } from './raw.ts'

export type Details = Pick<Photo, 'takenAt' | 'location' | 'caption' | 'rating' | 'camera' | 'tags'>
type Tags = Record<string, unknown> | undefined

const wanted = { tiff: true, exif: true, gps: true, xmp: true, iptc: true, reviveValues: false }
const readable = new Set(['jpeg', 'tiff', 'heic'])

const read = (block: Buffer): Promise<Tags> => parse(block, wanted).catch(() => undefined)

async function tags({ kind, bytes }: Source): Promise<Tags[]> {
  if (readable.has(kind)) return [await read(bytes)]
  if (kind === 'raw') return Promise.all(tiffParts(bytes).map(read))
  if (kind === 'bmp') return []
  const { exif, xmp } = await sharp(bytes, { limitInputPixels: false }).metadata()
  const groups = xmp && (await sidecar(xmp, wanted, 'xmp').catch(() => undefined))
  return [
    ...(Object.values(groups ?? {}) as Tags[]),
    exif && (await read(exif.subarray(exif.toString('latin1', 0, 4) === 'Exif' ? 6 : 0))),
  ]
}

function place(latitude: unknown, longitude: unknown): Photo['location'] {
  return typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180 &&
    (latitude !== 0 || longitude !== 0)
    ? { latitude, longitude }
    : null
}

function words(value: unknown): string {
  const text = typeof value === 'object' && value && 'value' in value ? value.value : value
  return typeof text === 'string' ? text.trim() : ''
}

function cameraName(maker: unknown, model: unknown): string {
  const [first, second] = [words(maker), words(model)]
  return second.toLowerCase().startsWith(first.toLowerCase()) ? second : `${first} ${second}`
}

const mostTags = 100

export async function details(source: Source): Promise<Details> {
  const found: Record<string, unknown> = Object.assign({}, ...(await tags(source)))
  const rating = Number(found.Rating)
  const camera = cameraName(found.Make, found.Model).slice(0, 200)
  const keywords = [found.subject ?? found.Keywords]
    .flat()
    .map((tag) => words(tag).slice(0, 200))
    .filter(Boolean)
    .slice(0, mostTags)
  return {
    takenAt:
      dateInPhoto(found.DateTimeOriginal, found.OffsetTimeOriginal) ??
      dateInPhoto(found.CreateDate, found.OffsetTimeDigitized) ??
      dateInPhoto(found.DateCreated, undefined),
    location: place(found.latitude, found.longitude),
    caption: words(found.description) || words(found.Caption),
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : 0,
    ...(camera && { camera }),
    ...(keywords.length && { tags: keywords }),
  }
}
