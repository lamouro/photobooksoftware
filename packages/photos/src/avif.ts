import sharp from 'sharp'
import { flatPicture } from './flat.ts'
import { conversionFor } from './heic.ts'
import { type ColorCode, toStandardRange } from './standard-range.ts'

function conversion(bytes: Buffer): ColorCode | undefined {
  try {
    return conversionFor(bytes)
  } catch {
    return undefined
  }
}

export async function decodeAvif(bytes: Buffer): Promise<Buffer> {
  const convert = conversion(bytes)
  if (!convert) return bytes
  const picture = sharp(bytes, { failOn: 'error', limitInputPixels: false, ignoreIcc: true })
  const { bitsPerSample: depth = 8 } = await picture.metadata()
  const { data, info } = await picture
    .toColourspace('rgb16')
    .removeAlpha()
    .raw({ depth: 'ushort' })
    .toBuffer({ resolveWithObject: true })
  const source = new Uint16Array(data.buffer, data.byteOffset, data.length / 2)
  for (let at = 0; at < source.length; at++) source[at] = (source[at] ?? 0) >> (16 - depth)
  const { file, pixels } = flatPicture(info.width, info.height)
  toStandardRange(source, pixels, depth, convert)
  return file
}
