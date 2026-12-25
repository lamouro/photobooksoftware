import { createWriteStream } from 'node:fs'
import { mkdir, rm, statfs, utimes } from 'node:fs/promises'
import { basename, dirname, extname, join, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { crc32 } from 'node:zlib'
import { type Entry, openPromise, type ZipFile } from 'yauzl'
import { identify } from './kind.ts'
import type { ImportProgress, SkipReason } from './messages.ts'

type Skipped = { path: string; reason: SkipReason }
type Options = { signal: AbortSignal; onProgress: ((progress: ImportProgress) => void) | undefined }

const mostEntries = 500_000
const mostGrowth = 100
const growthAllowed = 1024 ** 3
const roomToLeave = 512 * 1024 ** 2
const largestFile = 512 * 1024 ** 2
const headSize = 4096
const unsafeName = /^(?:invalid (?:characters|relative path)|absolute path)/
const mostCopies = 100
const longestName = 150
const longestEnding = 20
const videoName = /\.(?:3gp|avi|m2ts|m4v|mkv|mov|mp4|mpe?g|mts|webm|wmv)$/i
const reservedName = /^(?:con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i

class Refused extends Error {
  readonly reason: SkipReason
  constructor(reason: SkipReason) {
    super(reason)
    this.reason = reason
  }
}

const sum = (entries: Entry[], size: (entry: Entry) => number) =>
  entries.reduce((total, entry) => total + size(entry), 0)

async function list(zip: ZipFile): Promise<Entry[]> {
  const entries: Entry[] = []
  for await (const entry of zip.eachEntry()) {
    if (entries.length >= mostEntries) throw new Refused('unsafe')
    entries.push(entry)
  }
  const packed = sum(entries, ({ compressedSize }) => compressedSize)
  const whole = sum(entries, ({ uncompressedSize }) => uncompressedSize)
  const isBomb = whole > growthAllowed && whole > zip.fileSize * mostGrowth
  if (packed > zip.fileSize || isBomb) throw new Refused('unsafe')
  return entries.filter(({ fileName }) => !fileName.endsWith('/'))
}

function shortened(name: string): string {
  if (name.length <= longestName) return name
  const ending = extname(name).slice(0, longestEnding)
  const start = name.slice(0, longestName - ending.length)
  return `${start.replace(/[\ud800-\udbff]$/, '')}${ending}`
}

export const windowsName = (part: string) =>
  shortened(part)
    .replaceAll(/[<>:"|?*\\/\p{Cc}]/gu, '_')
    .replace(/[. ]+$/, '_')
    .replace(reservedName, '_$&')

async function* checked(entry: Entry, chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  let head = Buffer.alloc(0)
  let isKnown = false
  let sumSoFar = 0
  function look(): Buffer {
    const kind = identify(head)
    if (kind === 'video' || kind === 'document') throw new Refused(kind)
    if (entry.uncompressedSize > largestFile) throw new Refused('too-large')
    isKnown = true
    return head
  }
  for await (const chunk of chunks) {
    sumSoFar = crc32(chunk, sumSoFar)
    if (isKnown) yield chunk
    else {
      head = Buffer.concat([head, chunk])
      if (head.length >= headSize) yield look()
    }
  }
  if (!isKnown) yield look()
  if (sumSoFar !== entry.crc32) throw new Refused('damaged')
}

const codeOf = (error: unknown) =>
  error instanceof Error && 'code' in error ? error.code : undefined

async function write(zip: ZipFile, entry: Entry, root: string, signal: AbortSignal) {
  const inside = entry.fileName.split('/').filter(Boolean).map(windowsName)
  for (let copy = 1; copy <= mostCopies; copy += 1) {
    const path = join(copy === 1 ? root : `${root} (${copy})`, ...inside)
    await mkdir(dirname(path), { recursive: true })
    const source = await zip.openReadStreamPromise(entry)
    try {
      const target = createWriteStream(path, { flags: 'wx' })
      await pipeline(source, (chunks) => checked(entry, chunks), target, { signal })
      const time = entry.getLastModDate()
      if (!Number.isNaN(time.getTime())) await utimes(path, time, time)
      return
    } catch (error) {
      if (codeOf(error) === 'EEXIST') continue
      await rm(path, { force: true })
      throw error
    }
  }
  throw new Refused('unsafe')
}

function reasonFor(error: unknown): SkipReason {
  if (error instanceof Refused) return error.reason
  if (codeOf(error)) return 'unreadable'
  return error instanceof Error && unsafeName.test(error.message) ? 'unsafe' : 'damaged'
}

export async function unpack(
  zips: string[],
  folder: string,
  { signal, onProgress }: Options,
): Promise<Skipped[]> {
  const roots = new Set<string>()
  const skipped: Skipped[] = []
  for (const path of zips) {
    let zip: ZipFile | undefined
    try {
      zip = await openPromise(path, { autoClose: false })
      const entries = await list(zip)
      await mkdir(folder, { recursive: true })
      const { bavail, bsize } = await statfs(folder)
      const needed = sum(entries, ({ fileName, uncompressedSize }) =>
        videoName.test(fileName) ? 0 : uncompressedSize,
      )
      if (needed > bavail * bsize - roomToLeave)
        throw Object.assign(new Error('No room to unpack'), { code: 'ENOSPC' })
      const name = windowsName(basename(path, extname(path)))
      let root = join(folder, name)
      for (let copy = 2; roots.has(root); copy += 1) root = join(folder, `${name} (${copy})`)
      roots.add(root)
      for (const [done, entry] of entries.entries()) {
        const { fileName } = entry
        onProgress?.({
          done,
          total: entries.length,
          name: basename(path),
          waiting: false,
          unpacking: true,
        })
        try {
          if (entry.isEncrypted()) throw new Refused('unreadable')
          await write(zip, entry, root, signal)
        } catch (error) {
          if (signal.aborted || codeOf(error) === 'ENOSPC') throw error
          const reason = error instanceof Refused ? error.reason : 'damaged'
          skipped.push({ path: `${path}${sep}${fileName}`, reason })
        }
      }
    } catch (error) {
      if (signal.aborted || codeOf(error) === 'ENOSPC') throw error
      skipped.push({ path, reason: reasonFor(error) })
    } finally {
      zip?.close()
    }
  }
  return skipped
}
