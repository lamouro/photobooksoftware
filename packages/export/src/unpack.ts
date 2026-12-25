import { inflateSync } from 'node:zlib'

const largestStream = 128 * 1024 ** 2

export class TooComplex extends Error {}

function inflated(bytes: Buffer): Buffer | null {
  try {
    return inflateSync(bytes, { maxOutputLength: largestStream })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') {
      throw new TooComplex('A part is too large')
    }
    return null
  }
}

function fromHex(bytes: Buffer): Buffer | null {
  const [digits = ''] = bytes.toString('latin1').replaceAll(/\s/g, '').split('>', 1)
  if (/[^\da-f]/i.test(digits)) return null
  return Buffer.from(digits.length % 2 ? `${digits}0` : digits, 'hex')
}

function fromBase85(bytes: Buffer): Buffer | null {
  const text = bytes.toString('latin1').replaceAll(/\s/g, '').replace(/^<~/, '')
  const [digits = ''] = text.split('~', 1)
  if (/[^!-uz]/.test(digits)) return null
  if (digits.length > largestStream / 4) throw new TooComplex('A part is too large')
  const result = Buffer.alloc(digits.length * 4)
  let size = 0
  let group: number[] = []
  const finish = (count: number) => {
    const number = group.reduce((sum, digit) => sum * 85 + digit, 0)
    for (let index = 0; index < count; index++) {
      result[size++] = Math.floor(number / 256 ** (3 - index)) % 256
    }
    group = []
  }
  for (let at = 0; at < digits.length; at++) {
    if (digits[at] === 'z') {
      if (group.length) return null
      size += 4
      continue
    }
    group.push(digits.charCodeAt(at) - 33)
    if (group.length === 5) finish(4)
  }
  if (group.length) {
    const missing = 5 - group.length
    group.push(...Array.from({ length: missing }, () => 84))
    finish(4 - missing)
  }
  return result.subarray(0, size)
}

export const unpackers = new Map<string, (bytes: Buffer) => Buffer | null>([
  ['/FlateDecode', inflated],
  ['/Fl', inflated],
  ['/ASCIIHexDecode', fromHex],
  ['/AHx', fromHex],
  ['/ASCII85Decode', fromBase85],
  ['/A85', fromBase85],
])
