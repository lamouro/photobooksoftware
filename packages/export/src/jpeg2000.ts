const spaces = new Map<number, 'gray' | 'cmyk' | 'rgb'>([
  [12, 'cmyk'],
  [17, 'gray'],
])
const profiles = new Map<string, 'gray' | 'cmyk' | 'rgb'>([
  ['GRAY', 'gray'],
  ['CMYK', 'cmyk'],
])
const codestream = 0xff4fff51
const mostBoxes = 1000

function* boxesIn(bytes: Buffer): Generator<{ type: string; body: Buffer }> {
  let at = 0
  for (let count = 0; at + 8 <= bytes.length && count < mostBoxes; count++) {
    const length = bytes.readUInt32BE(at)
    const isLong = length === 1 && at + 16 <= bytes.length
    const size = isLong ? Number(bytes.readBigUInt64BE(at + 8)) : length || bytes.length - at
    const head = isLong ? 16 : 8
    if (size < head) return
    yield {
      type: bytes.toString('latin1', at + 4, at + 8),
      body: bytes.subarray(at + head, at + size),
    }
    at += size
  }
}

const bodyOf = (bytes: Buffer, type: string): Buffer | undefined =>
  [...boxesIn(bytes)].find((box) => box.type === type)?.body

export function jpeg2000Color(bytes: Buffer): 'gray' | 'cmyk' | 'rgb' | null {
  const color = bodyOf(bodyOf(bytes, 'jp2h') ?? Buffer.alloc(0), 'colr')
  if (color?.[0] === 1 && color.length >= 7) return spaces.get(color.readUInt32BE(3)) ?? 'rgb'
  if (color?.[0] === 2 && color.length >= 23) {
    return profiles.get(color.toString('latin1', 19, 23)) ?? 'rgb'
  }
  const data = bodyOf(bytes, 'jp2c') ?? bytes
  if (data.length < 42 || data.readUInt32BE(0) !== codestream) return null
  const channels = data.readUInt16BE(40)
  return channels < 3 ? 'gray' : channels === 4 ? 'cmyk' : 'rgb'
}
