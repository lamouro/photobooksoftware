import sharp, { type Metadata, type Sharp } from 'sharp'
import { decodeAvif } from './avif.ts'
import { bmpSize, decodeBmp } from './bmp.ts'
import { decodeHeic, heicSize } from './heic.ts'
import { identify, isRaw, type OtherKind, type PhotoKind } from './kind.ts'
import { largestJpeg, rawTurn } from './raw.ts'

type Size = { width: number; height: number }

export type Source = Size & { kind: PhotoKind; bytes: Buffer; decoded: number }

const degrees: Record<number, number> = { 3: 180, 4: 180, 5: 270, 6: 90, 7: 90, 8: 270 }
const mirrored = new Set([2, 4, 5, 7])
const heicPixel = 14
const plainPixel = 4
const streamedPixel = 1
const options = { failOn: 'error', limitInputPixels: false } as const

export function photoKind(bytes: Buffer): PhotoKind | OtherKind | undefined {
  const kind = identify(bytes)
  return kind === 'tiff' && isRaw(bytes) ? 'raw' : kind
}

function bytesPerPixel(kind: PhotoKind, fileSize: number, about: Metadata): number {
  const { width, height, channels, depth, isProgressive, orientation = 1 } = about
  if (kind === 'avif') return depth === 'uchar' ? 18 : 24
  const sample = { uchar: 1, ushort: 2 }[depth as string] ?? 8
  const packed = fileSize < width * height * channels * sample
  if (orientation === 1 && kind === 'tiff' && !packed) return streamedPixel
  if (orientation === 1 && kind !== 'tiff' && !isProgressive) return plainPixel
  return Math.max(plainPixel, channels * (isProgressive ? Math.max(2, sample) : sample))
}

async function sizeOf(bytes: Buffer, kind: PhotoKind): Promise<Size & { pixel: number }> {
  if (kind === 'heic') return { ...heicSize(bytes), pixel: heicPixel }
  if (kind === 'bmp') return { ...bmpSize(bytes), pixel: plainPixel }
  if (kind === 'raw') {
    const preview = largestJpeg(bytes)
    const turned = (degrees[await rawTurn(bytes)] ?? 0) % 180 !== 0
    return {
      pixel: plainPixel,
      width: turned ? preview.height : preview.width,
      height: turned ? preview.width : preview.height,
    }
  }
  const about = await sharp(bytes, options).metadata()
  return { ...about.autoOrient, pixel: bytesPerPixel(kind, bytes.length, about) }
}

export async function measure(bytes: Buffer, kind: PhotoKind): Promise<Source> {
  const { width, height, pixel } = await sizeOf(bytes, kind)
  return { kind, bytes, width, height, decoded: width * height * pixel }
}

export async function upright({ kind, bytes }: Source): Promise<Sharp> {
  if (kind === 'heic') return sharp(decodeHeic(bytes), options)
  if (kind === 'bmp') return sharp(decodeBmp(bytes), options)
  if (kind === 'raw') {
    const turn = await rawTurn(bytes)
    return sharp(largestJpeg(bytes).bytes, options)
      .flop(mirrored.has(turn))
      .rotate(degrees[turn] ?? 0)
  }
  if (kind === 'avif') return sharp(await decodeAvif(bytes), options).autoOrient()
  return sharp(bytes, options).autoOrient()
}

export async function openPicture(bytes: Buffer): Promise<Sharp> {
  const kind = photoKind(bytes)
  if (!kind || kind === 'video' || kind === 'document') throw new Error('This is not a photo')
  return upright(await measure(bytes, kind))
}
