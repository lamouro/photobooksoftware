type Field = [tag: number, type: 3 | 4, values: number[]]

const folder = (fields: Field[], at: number) => {
  const bytes = Buffer.alloc(2 + fields.length * 12 + 4)
  bytes.writeUInt16LE(fields.length, 0)
  fields.forEach(([tag, type, [value = 0]], index) => {
    const entry = 2 + index * 12
    bytes.writeUInt16LE(tag, entry)
    bytes.writeUInt16LE(type, entry + 2)
    bytes.writeUInt32LE(1, entry + 4)
    bytes.writeUInt32LE(value, entry + 8)
  })
  return { bytes, end: at + bytes.length }
}

export function rawFile(jpeg: Buffer, orientation: number, sensor = true): Buffer {
  const header = Buffer.from('49492a0008000000', 'hex')
  const mainFields = (sub: number): Field[] => [
    [256, 4, [160]],
    [257, 4, [120]],
    [274, 3, [orientation]],
    [330, 4, [sub]],
  ]
  const { end: subAt } = folder(mainFields(0), 8)
  const sub = folder([[262, 3, [sensor ? 32803 : 2]]], subAt)
  return Buffer.concat([
    header,
    folder(mainFields(subAt), 8).bytes,
    sub.bytes,
    jpeg,
    Buffer.alloc(64),
  ])
}

export function box(name: string, ...content: Buffer[]): Buffer {
  const body = Buffer.concat(content)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8, 0)
  head.write(name, 4, 'latin1')
  return Buffer.concat([head, body])
}

export const degreesOf = (degrees: number, minutes: number): Buffer =>
  Buffer.from(Uint32Array.of(degrees, 1, minutes, 1, 0, 1).buffer)

export function tiffBlock(entries: [tag: number, type: number, value: Buffer][]): Buffer {
  const head = Buffer.alloc(8 + 2 + entries.length * 12 + 4)
  head.write('49492a0008000000', 'hex')
  head.writeUInt16LE(entries.length, 8)
  const values: Buffer[] = []
  let end = head.length
  entries.forEach(([tag, type, value], index) => {
    const at = 10 + index * 12
    head.writeUInt16LE(tag, at)
    head.writeUInt16LE(type, at + 2)
    head.writeUInt32LE(value.length / (type === 5 ? 8 : 1), at + 4)
    if (value.length <= 4) value.copy(head, at + 8)
    else {
      head.writeUInt32LE(end, at + 8)
      values.push(value)
      end += value.length
    }
  })
  return Buffer.concat([head, ...values])
}

export const movie = Buffer.concat([
  box('ftyp', Buffer.from('qt  \0\0\0\0qt  ', 'latin1')),
  box('mdat', Buffer.alloc(2000, 7)),
])

export const pdf = Buffer.from('%PDF-1.7\n%%EOF\n')
export const drawing = Buffer.from(
  '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
)

type Bitmap = {
  depth: 1 | 4 | 8 | 16 | 24 | 32
  topDown?: boolean
  masks?: readonly number[]
}

export function bitmap(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number],
  { depth, topDown = false, masks }: Bitmap,
): Buffer {
  const palette: string[] = []
  const stride = Math.ceil((width * depth) / 32) * 4
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const row = (topDown ? y : height - 1 - y) * stride
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x, y)
      if (depth === 24) pixels.set([b, g, r], row + x * 3)
      else if (depth === 32) pixels.set([b, g, r, 0], row + x * 4)
      else if (depth === 16) {
        const packed = masks
          ? ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
          : ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
        pixels.writeUInt16LE(packed, row + x * 2)
      } else {
        const name = [b, g, r, 0].join()
        if (!palette.includes(name)) palette.push(name)
        const bit = x * depth
        const at = row + (bit >> 3)
        pixels[at] = pixels.readUInt8(at) | (palette.indexOf(name) << (8 - depth - (bit & 7)))
      }
    }
  }
  const table = Buffer.alloc(depth <= 8 ? 4 << depth : (masks?.length ?? 0) * 4)
  palette.forEach((entry, index) => table.set(entry.split(',').map(Number), index * 4))
  masks?.forEach((mask, index) => table.writeUInt32LE(mask, index * 4))
  const header = Buffer.alloc(54)
  header.write('BM')
  header.writeUInt32LE(54 + table.length + pixels.length, 2)
  header.writeUInt32LE(54 + table.length, 10)
  header.writeUInt32LE(40, 14)
  header.writeInt32LE(width, 18)
  header.writeInt32LE(topDown ? -height : height, 22)
  header.writeUInt16LE(1, 26)
  header.writeUInt16LE(depth, 28)
  header.writeUInt32LE(masks ? 3 : 0, 30)
  return Buffer.concat([header, table, pixels])
}
