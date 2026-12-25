import { createWriteStream, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import yazl from 'yazl'

export async function writeZip(path: string, files: Record<string, Buffer | string>) {
  mkdirSync(dirname(path), { recursive: true })
  const zip = new yazl.ZipFile()
  for (const [name, content] of Object.entries(files)) {
    zip.addBuffer(Buffer.from(content), name, { mtime: new Date(1.2e12) })
  }
  zip.end()
  await pipeline(zip.outputStream, createWriteStream(path))
  return path
}
