/// <reference path="./exifr.d.ts" />
import { orientation } from 'exifr/dist/full.esm.mjs'

export type Preview = { width: number; height: number; bytes: Buffer }

const start = Buffer.from('ffd8ff', 'hex')

function jpegAt(bytes: Buffer, from: number): Preview | undefined {
  let at = from + 2
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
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
  let best: Preview = { width: 0, height: 0, bytes }
  for (let at = bytes.indexOf(start); at >= 0; at = bytes.indexOf(start, at + 3)) {
    const found = jpegAt(bytes, at)
    if (found && found.width * found.height > best.width * best.height) best = found
  }
  return best
}

export function tiffParts(bytes: Buffer): Buffer[] {
  if (bytes.toString('latin1', 4, 8) !== 'ftyp') return [bytes]
  return ['CMT1', 'CMT2', 'CMT4'].flatMap((name) => {
    const at = bytes.indexOf(name, 0, 'latin1')
    return at < 4 ? [] : [bytes.subarray(at + 4, at + bytes.readUInt32BE(at - 4) - 4)]
  })
}

export async function rawTurn(bytes: Buffer): Promise<number> {
  const [main = bytes] = tiffParts(bytes)
  return (await orientation(main).catch(() => undefined)) ?? 1
}
