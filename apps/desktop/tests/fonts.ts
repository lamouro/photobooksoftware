import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type ChangeFont = (bytes: Buffer, os2: number) => void

const wide = (text: string) => Buffer.from(text, 'utf16le').swap16()

export function renameFont(path: string, folder: string, to: string, change?: ChangeFont): void {
  const bytes = readFileSync(path)
  const tables = bytes.readUInt16BE(4)
  for (let at = 12; at < 12 + tables * 16; at += 16) {
    if (bytes.toString('latin1', at, at + 4) === 'OS/2') change?.(bytes, bytes.readUInt32BE(at + 8))
  }
  let place = bytes.indexOf(wide('Alice'))
  while (place >= 0) {
    wide(to).copy(bytes, place)
    place = bytes.indexOf(wide('Alice'), place)
  }
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `${to}.TTF`), bytes)
}
