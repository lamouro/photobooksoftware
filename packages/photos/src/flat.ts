const short = 3
const long = 4
const undefinedBytes = 7
const rowsPerStrip = 64

export type Flat = { file: Buffer; pixels: Buffer }

export function flatPicture(width: number, height: number, profile?: Buffer): Flat {
  const stride = width * 3
  const strips = Math.ceil(height / rowsPerStrip)
  const fields = profile ? 10 : 9
  const bits = 8 + 2 + fields * 12 + 4
  const offsets = bits + 6
  const counts = offsets + strips * 4
  const profileAt = counts + strips * 4
  const start = profileAt + (profile?.length ?? 0)
  const file = Buffer.allocUnsafe(start + stride * height)
  file.fill(0, 0, start)
  file.write('II*\0', 'latin1')
  file.writeUInt32LE(8, 4)
  file.writeUInt16LE(fields, 8)
  const list = (value: number) => (strips === 1 ? file.readUInt32LE(value) : value)
  for (let strip = 0; strip < strips; strip++) {
    const row = strip * rowsPerStrip
    file.writeUInt32LE(start + row * stride, offsets + strip * 4)
    file.writeUInt32LE(Math.min(rowsPerStrip, height - row) * stride, counts + strip * 4)
  }
  for (let channel = 0; channel < 3; channel++) file.writeUInt16LE(8, bits + channel * 2)
  const entries = [
    [256, long, 1, width],
    [257, long, 1, height],
    [258, short, 3, bits],
    [259, short, 1, 1],
    [262, short, 1, 2],
    [273, long, strips, list(offsets)],
    [277, short, 1, 3],
    [278, long, 1, rowsPerStrip],
    [279, long, strips, list(counts)],
    ...(profile ? [[34675, undefinedBytes, profile.length, profileAt]] : []),
  ] as [number, number, number, number][]
  entries.forEach(([tag, type, count, value], index) => {
    const at = 10 + index * 12
    file.writeUInt16LE(tag, at)
    file.writeUInt16LE(type, at + 2)
    file.writeUInt32LE(count, at + 4)
    file.writeUInt32LE(value, at + 8)
  })
  profile?.copy(file, profileAt)
  return { file, pixels: file.subarray(start) }
}
