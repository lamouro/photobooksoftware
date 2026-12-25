import { flatPicture } from './flat.ts'

export function bmpSize(bytes: Buffer): { width: number; height: number } {
  return { width: bytes.readInt32LE(18), height: Math.abs(bytes.readInt32LE(22)) }
}

export function decodeBmp(bytes: Buffer): Buffer {
  const pixelsAt = bytes.readUInt32LE(10)
  const headerSize = bytes.readUInt32LE(14)
  const { width, height } = bmpSize(bytes)
  const topDown = bytes.readInt32LE(22) < 0
  const depth = bytes.readUInt16LE(28)
  const compression = bytes.readUInt32LE(30)
  const stride = Math.ceil((width * depth) / 32) * 4
  const masked = compression === 3 || compression === 6
  if (
    headerSize < 40 ||
    ![1, 4, 8, 16, 24, 32].includes(depth) ||
    (compression !== 0 && !masked) ||
    pixelsAt + stride * height > bytes.length
  ) {
    throw new Error('This bitmap cannot be read')
  }
  const { file, pixels } = flatPicture(width, height)
  const paletteAt = 14 + headerSize
  const masks = masked
    ? [54, 58, 62].map((at) => bytes.readUInt32LE(at))
    : depth === 16
      ? [0x7c00, 0x3e0, 0x1f]
      : [0xff0000, 0xff00, 0xff]
  const channels = masks.map((mask) => {
    const shift = mask ? 31 - Math.clz32(mask & -mask) : 0
    return { mask, shift, scale: 255 / (mask >>> shift || 1) }
  })
  for (let y = 0; y < height; y++) {
    const row = pixelsAt + (topDown ? y : height - 1 - y) * stride
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 3
      if (depth === 16 || depth === 32) {
        const at = row + (x * depth) / 8
        const value = depth === 16 ? bytes.readUInt16LE(at) : bytes.readUInt32LE(at)
        channels.forEach(({ mask, shift, scale }, channel) => {
          pixels[out + channel] = Math.round(((value & mask) >>> shift) * scale)
        })
        continue
      }
      const packed = bytes.readUInt8(row + ((x * depth) >> 3))
      const entry = (packed >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1)
      const from = depth === 24 ? row + x * 3 : paletteAt + entry * 4
      pixels[out] = bytes.readUInt8(from + 2)
      pixels[out + 1] = bytes.readUInt8(from + 1)
      pixels[out + 2] = bytes.readUInt8(from)
    }
  }
  return file
}
