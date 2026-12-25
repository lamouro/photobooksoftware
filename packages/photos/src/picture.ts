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

export async function upright({ kind, bytes }: Source): Promise<Sharp> {
  if (kind === 'heic') return sharp(decodeHeic(bytes), options)
  if (kind === 'bmp') return sharp(decodeBmp(bytes), options)
  if (kind === 'raw') {
    const angle = degrees[await rawTurn(bytes)] ?? 0
    return sharp(largestJpeg(bytes).bytes, options).rotate(angle)
  }
  return sharp(bytes, options).autoOrient()
}

export async function openPicture(bytes: Buffer): Promise<Sharp> {
  const kind = photoKind(bytes)
  if (!kind || kind === 'video' || kind === 'document') throw new Error('This is not a photo')
  return upright(await measure(bytes, kind))
}
