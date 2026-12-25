import sharp, { type Sharp } from 'sharp'
import { bmpSize, decodeBmp } from './bmp.ts'
import { decodeHeic, heicSize } from './heic.ts'
import { identify, isRaw, type OtherKind, type PhotoKind } from './kind.ts'
import { largestJpeg, rawTurn } from './raw.ts'

type Size = { width: number; height: number }

export type Source = Size & { kind: PhotoKind; bytes: Buffer }

const degrees: Record<number, number> = { 3: 180, 6: 90, 8: 270 }
const options = { failOn: 'error', limitInputPixels: false } as const

export function photoKind(bytes: Buffer): PhotoKind | OtherKind | undefined {
  const kind = identify(bytes)
  return kind === 'tiff' && isRaw(bytes) ? 'raw' : kind
}

export async function measure(bytes: Buffer, kind: PhotoKind): Promise<Source> {
  if (kind === 'heic') return { kind, bytes, ...heicSize(bytes) }
  if (kind === 'bmp') return { kind, bytes, ...bmpSize(bytes) }
  if (kind === 'raw') {
    const preview = largestJpeg(bytes)
    const turned = (degrees[await rawTurn(bytes)] ?? 0) % 180 !== 0
    return {
      kind,
      bytes,
      width: turned ? preview.height : preview.width,
      height: turned ? preview.width : preview.height,
    }
  }
  const { autoOrient } = await sharp(bytes, options).metadata()
  return { kind, bytes, width: autoOrient.width, height: autoOrient.height }
}

async function open(bytes: Buffer, ownColors: boolean): Promise<Sharp> {
  if (!ownColors) return sharp(bytes, options)
  const { space, depth } = await sharp(bytes, options).metadata()
  return sharp(bytes, { ...options, ignoreIcc: space === 'srgb' && depth === 'uchar' })
}

export async function upright({ kind, bytes }: Source, ownColors = false): Promise<Sharp> {
  if (kind === 'heic') return open(decodeHeic(bytes), ownColors)
  if (kind === 'bmp') return open(decodeBmp(bytes), ownColors)
  if (kind === 'raw') {
    const angle = degrees[await rawTurn(bytes)] ?? 0
    return (await open(largestJpeg(bytes).bytes, ownColors)).rotate(angle)
  }
  return (await open(bytes, ownColors)).autoOrient()
}

export async function openPicture(bytes: Buffer, ownColors = false): Promise<Sharp> {
  const kind = photoKind(bytes)
  if (!kind || kind === 'video' || kind === 'document') throw new Error('This is not a photo')
  return upright(await measure(bytes, kind), ownColors)
}
