/// <reference path="./exifr.d.ts" />
import { orientation } from 'exifr/dist/full.esm.mjs'

export type Preview = { width: number; height: number; bytes: Buffer }

const start = Buffer.from('ffd8ff', 'hex')
const largestPart = 1024 * 1024
const cr3Parts = [
  ['CMT1', 0],
  ['CMT2', 0x8769],
  ['CMT4', 0x8825],
] as const

function jpegAt(bytes: Buffer, from: number, seen: Uint8Array): Preview | undefined {
  let at = from + 2
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const bit = 1 << (at & 7)
    const marks = seen[at >> 3] ?? 0
    if (marks & bit) return undefined
    seen[at >> 3] = marks | bit
    const marker = bytes.readUInt8(at + 1)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        width: bytes.readUInt16BE(at + 7),
        height: bytes.readUInt16BE(at + 5),
        bytes: bytes.subarray(from),
      }
    }
    if (marker < 0xc0 || marker === 0xc3 || (marker >= 0xd0 && marker <= 0xda)) return undefined
    at += 2 + bytes.readUInt16BE(at + 2)
  }
  return undefined
}

export function largestJpeg(bytes: Buffer): Preview {
  const seen = new Uint8Array(Math.ceil(bytes.length / 8))
  let best: Preview = { width: 0, height: 0, bytes }
  for (let at = bytes.indexOf(start); at >= 0; at = bytes.indexOf(start, at + 3)) {
    const found = jpegAt(bytes, at, seen)
    if (found && found.width * found.height > best.width * best.height) best = found
  }
  return best
}

function nested(block: Buffer, pointer: number): Buffer {
  const whole = Buffer.concat([block, Buffer.alloc(18)])
  const view = new DataView(whole.buffer, whole.byteOffset, whole.length)
  const little = block[0] === 0x49
  view.setUint16(block.length, 1, little)
  view.setUint16(block.length + 2, pointer, little)
  view.setUint16(block.length + 4, 4, little)
  view.setUint32(block.length + 6, 1, little)
  view.setUint32(block.length + 10, view.getUint32(4, little), little)
  view.setUint32(4, block.length, little)
  return whole
}

export function tiffParts(bytes: Buffer): Buffer[] {
  if (bytes.toString('latin1', 4, 8) !== 'ftyp') return [bytes]
  return cr3Parts.flatMap(([name, pointer]) => {
    const at = bytes.indexOf(name, 0, 'latin1')
    if (at < 4) return []
    const size = Math.min(bytes.readUInt32BE(at - 4) - 8, largestPart)
    if (size < 8 || at + 4 + size > bytes.length) return []
    const block = bytes.subarray(at + 4, at + 4 + size)
    return [pointer ? nested(block, pointer) : block]
  })
}

export async function rawTurn(bytes: Buffer): Promise<number> {
  const [main = bytes] = tiffParts(bytes)
  return (await orientation(main).catch(() => undefined)) ?? 1
}
