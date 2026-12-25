import { type Photo, shorten } from '@photobook/core'
import { parse, sidecar } from 'exifr/dist/full.esm.mjs'
import sharp, { type Metadata } from 'sharp'
import { dateInPhoto } from './dates.ts'
import type { Source } from './picture.ts'
import { tiffParts } from './raw.ts'

export type Details = Pick<Photo, 'takenAt' | 'location' | 'caption' | 'rating' | 'camera' | 'tags'>
type Tags = Record<string, unknown> | undefined

const wanted = { tiff: true, exif: true, gps: true, xmp: true, iptc: true, reviveValues: false }
const readable = new Set(['jpeg', 'tiff'])

const read = (block: Buffer): Promise<Tags> => parse(block, wanted).catch(() => undefined)

async function tags({ kind, bytes }: Source): Promise<Tags[]> {
  if (readable.has(kind)) return [await read(bytes)]
  if (kind === 'raw') return Promise.all(tiffParts(bytes).map(read))
  if (kind === 'bmp') return []
  const { exif, xmp } = await sharp(bytes, { limitInputPixels: false })
    .metadata()
    .catch((): Partial<Metadata> => ({}))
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
const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const withoutCodes = (text: string) =>
  text.replaceAll(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (all, ...codes) => {
    const [decimal, hex, name] = codes as (string | undefined)[]
    if (name) return named[name] ?? all
    const code = decimal ? Number(decimal) : parseInt(hex ?? '', 16)
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  })

export async function details(source: Source): Promise<Details> {
  const found: Record<string, unknown> = Object.assign({}, ...(await tags(source)))
  const rating = Number(found.Rating)
  const camera = shorten(cameraName(found.Make, found.Model), 200)
  const keywords = [found.subject ?? found.Keywords]
    .flat()
    .map((tag) => shorten(withoutCodes(words(tag)), 200))
    .filter(Boolean)
    .slice(0, mostTags)
  return {
    takenAt:
      dateInPhoto(found.DateTimeOriginal, found.OffsetTimeOriginal) ??
      dateInPhoto(found.CreateDate, found.OffsetTimeDigitized) ??
      dateInPhoto(found.DateCreated, undefined),
    location: place(found.latitude, found.longitude),
    caption: withoutCodes(words(found.description)) || words(found.Caption),
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : 0,
    ...(camera && { camera }),
    ...(keywords.length && { tags: keywords }),
  }
}
