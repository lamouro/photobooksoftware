import { open, readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { readArchive } from '@photobook/photos'
import type { ChosenText } from '../shared/texts.ts'

const largestFile = 128 * 1024 ** 2
const oldFile = 'd0cf11e0'

async function startOf(path: string): Promise<{ start: Buffer; size: number }> {
  const file = await open(path)
  try {
    const { size } = await file.stat()
    const { buffer, bytesRead } = await file.read(Buffer.alloc(8), 0, 8, 0)
    return { start: buffer.subarray(0, bytesRead), size }
  } finally {
    await file.close()
  }
}

export async function readChosen(path: string): Promise<ChosenText> {
  const name = basename(path)
  try {
    const { start, size } = await startOf(path)
    if (start.toString('hex').startsWith(oldFile)) return { problem: 'old' }
    if (start.toString('latin1').startsWith('PK')) {
      const parts = await readArchive(path, (part) => /\.(?:xml|rels)$|\/media\//.test(part))
      return { name, file: { kind: 'word', parts } }
    }
    const isRtf = start.toString('latin1').startsWith('{\\rtf')
    if (!isRtf && extname(path).toLowerCase() !== '.txt') return { problem: 'unknown' }
    if (size > largestFile) return { problem: 'tooLarge' }
    const bytes = new Uint8Array(await readFile(path))
    return { name, file: { kind: isRtf ? 'rtf' : 'plain', bytes } }
  } catch {
    return { problem: 'unreadable' }
  }
}
