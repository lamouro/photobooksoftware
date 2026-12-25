import { flatPicture } from './flat.ts'

export function bmpSize(bytes: Buffer): { width: number; height: number } {
  const width = bytes.readInt32LE(18)
  const height = Math.abs(bytes.readInt32LE(22))
  if (width <= 0 || height === 0) throw new Error('This bitmap has no size')
  return { width, height }
}

function runLength(bytes: Buffer, start: number, depth: number, stride: number, height: number) {
  const rows = Buffer.alloc(stride * height)
  const width = (stride * 8) / depth
  let [at, x, y] = [start, 0, 0]
  const put = (entry: number) => {
    if (x < width) {
      const place = y * stride + ((x * depth) >> 3)
      rows[place] = rows.readUInt8(place) | (entry << (8 - depth - ((x * depth) & 7)))
    }
    x++
  }
  const entryIn = (from: number, index: number) =>
    depth === 8
      ? bytes.readUInt8(from + index)
      : (bytes.readUInt8(from + (index >> 1)) >> (index % 2 ? 0 : 4)) & 15
  while (y < height) {
    const count = bytes.readUInt8(at)
    const value = bytes.readUInt8(at + 1)
    at += 2
    if (count > 0) {
      for (let index = 0; index < count; index++) put(entryIn(at - 1, depth === 8 ? 0 : index % 2))
    } else if (value === 0) {
      x = 0
      y++
    } else if (value === 1) break
    else if (value === 2) {
      x += bytes.readUInt8(at)
      y += bytes.readUInt8(at + 1)
      at += 2
    } else {
      for (let index = 0; index < value; index++) put(entryIn(at, index))
      at += Math.ceil((value * depth) / 16) * 2
    }
  }
  return rows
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
  const packed = (compression === 1 && depth === 8) || (compression === 2 && depth === 4)
  if (
    headerSize < 40 ||
    ![1, 4, 8, 16, 24, 32].includes(depth) ||
    (compression !== 0 && !masked && !packed) ||
    (!packed && pixelsAt + stride * height > bytes.length)
  ) {
    throw new Error('This bitmap cannot be read')
  }
  const rows = packed ? runLength(bytes, pixelsAt, depth, stride, height) : bytes.subarray(pixelsAt)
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
    const row = (topDown ? y : height - 1 - y) * stride
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 3
      if (depth === 16 || depth === 32) {
        const at = row + (x * depth) / 8
        const value = depth === 16 ? rows.readUInt16LE(at) : rows.readUInt32LE(at)
        channels.forEach(({ mask, shift, scale }, channel) => {
          pixels[out + channel] = Math.round(((value & mask) >>> shift) * scale)
        })
        continue
      }
      const entry =
        (rows.readUInt8(row + ((x * depth) >> 3)) >> (8 - depth - ((x * depth) & 7))) &
        ((1 << depth) - 1)
      const from = depth === 24 ? pixelsAt + row + x * 3 : paletteAt + entry * 4
      pixels[out] = bytes.readUInt8(from + 2)
      pixels[out + 1] = bytes.readUInt8(from + 1)
      pixels[out + 2] = bytes.readUInt8(from)
    }
  }
  return file
}
