import type { Photo } from '@photobook/core'
import { parse, sidecar } from 'exifr/dist/full.esm.mjs'
import sharp from 'sharp'
import { dateInPhoto } from './dates.ts'
import type { Source } from './picture.ts'
import { tiffParts } from './raw.ts'

export type Details = Pick<Photo, 'takenAt' | 'location' | 'caption' | 'rating'>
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

export async function details(source: Source): Promise<Details> {
  const found: Record<string, unknown> = Object.assign({}, ...(await tags(source)))
  const rating = Number(found.Rating)
  return {
    takenAt:
      dateInPhoto(found.DateTimeOriginal, found.OffsetTimeOriginal) ??
      dateInPhoto(found.CreateDate, found.OffsetTimeDigitized) ??
      dateInPhoto(found.DateCreated, undefined),
    location: place(found.latitude, found.longitude),
    caption: words(found.description) || words(found.Caption),
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : 0,
  }
}
