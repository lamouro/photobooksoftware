import { type FileHandle, open, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bundledFaces, type FontFace } from '@photobook/text'

const english = 0x409
const normalWidth = 5
const noEmbedding = 0x2
const pathOf = 'installed/'

async function part(file: FileHandle, at: number, length: number): Promise<Buffer> {
  const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, at)
  if (bytesRead < length) throw new Error('The font ends early')
  return buffer
}

function nameIn(table: Buffer, wanted: number): string | undefined {
  const names = table.readUInt16BE(4)
  for (let at = 6; at < 6 + table.readUInt16BE(2) * 12; at += 12) {
    const [platform, , language, id, length, offset] = Array.from({ length: 6 }, (_, index) =>
      table.readUInt16BE(at + index * 2),
    ) as [number, number, number, number, number, number]
    if (platform !== 3 || language !== english || id !== wanted) continue
    return Buffer.from(table.subarray(names + offset, names + offset + length))
      .swap16()
      .toString('utf16le')
  }
  return undefined
}

async function readFace(path: string): Promise<Omit<FontFace, 'file'> | null> {
  const file = await open(path)
  try {
    const header = await part(file, 0, 12)
    if (!['\0\x01\0\0', 'OTTO', 'true'].includes(header.toString('latin1', 0, 4))) return null
    const list = await part(file, 12, header.readUInt16BE(4) * 16)
    const tables = new Map<string, [at: number, length: number]>()
    for (let at = 0; at < list.length; at += 16) {
      const place: [number, number] = [list.readUInt32BE(at + 8), list.readUInt32BE(at + 12)]
      tables.set(list.toString('latin1', at, at + 4), place)
    }
    const [names, style] = [tables.get('name'), tables.get('OS/2')]
    const isDrawn = tables.has('glyf') || tables.has('CFF ')
    if (!names || !style || !isDrawn || tables.has('fvar')) return null
    const table = await part(file, ...names)
    const os2 = await part(file, style[0], 64)
    const isNormal = os2.readUInt16BE(6) === normalWidth
    const family = (isNormal ? nameIn(table, 16) : undefined) ?? nameIn(table, 1)
    return family
      ? {
          family,
          weight: Math.min(1000, Math.max(1, os2.readUInt16BE(4))),
          italic: (os2.readUInt16BE(62) & 1) === 1,
          ...(os2.readUInt16BE(8) & noEmbedding && { noEmbedding: true as const }),
        }
      : null
  } finally {
    await file.close()
  }
}

export class InstalledFonts {
  readonly #folders: string[]
  readonly #paths: string[] = []
  #found: Promise<FontFace[]> | null = null

  constructor(folders: string[]) {
    this.#folders = folders
  }

  faces(): Promise<FontFace[]> {
    this.#found ??= this.#search()
    return this.#found
  }

  path(file: string): string | undefined {
    return file.startsWith(pathOf) ? this.#paths[Number(file.slice(pathOf.length))] : undefined
  }

  async read(file: string): Promise<Uint8Array> {
    const path = this.path(file)
    if (!path) throw new Error('That font is not installed')
    return readFile(path)
  }

  async #search(): Promise<FontFace[]> {
    const taken = new Set(bundledFaces.map(({ family }) => family.toLowerCase()))
    const faces = new Map<string, FontFace>()
    for (const folder of this.#folders) {
      const names = await readdir(folder).catch(() => [])
      for (const name of names.filter((each) => /\.(ttf|otf)$/i.test(each)).toSorted()) {
        const path = join(folder, name)
        const face = await readFace(path).catch(() => null)
        if (!face || taken.has(face.family.toLowerCase())) continue
        const key = `${face.family}|${face.weight}|${face.italic}`
        if (faces.has(key)) continue
        faces.set(key, { ...face, file: `${pathOf}${this.#paths.push(path) - 1}` })
      }
    }
    return [...faces.values()].toSorted((a, b) => a.family.localeCompare(b.family))
  }
}

export const windowsFontFolders = (): string[] => [
  join(process.env.WINDIR ?? String.raw`C:\Windows`, 'Fonts'),
  ...(process.env.LOCALAPPDATA
    ? [join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts')]
    : []),
]
