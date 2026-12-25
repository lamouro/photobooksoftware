import { appendFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { open, readFile, stat } from 'node:fs/promises'
import { parentPort, Worker } from 'node:worker_threads'
import sharp, { type Sharp } from 'sharp'
import { analysePicture } from './analysis.ts'
import { dateInName, dateInPhoto } from './dates.ts'
import { details } from './details.ts'
import { readSideFile } from './download.ts'
import { type Finder, loadFinder } from './faces.ts'
import { identify } from './kind.ts'
import { memoryLimit } from './memory.ts'
import { measure, photoKind, type Source, upright } from './picture.ts'
import type {
  Answer,
  Job,
  Prepared,
  Request,
  Shrink,
  ShrinkAnswer,
  SkipReason,
} from './messages.ts'

const previewSize = 1600
const thumbnailSize = 320
const smallestRawPreview = 1600
const longestCaption = 10_000
const headSize = 4096

type Held = { job: Job; bytes: Buffer; source: Source | undefined }

type Port = {
  on: (
    name: 'message',
    work: (message: Request | Shrink | { data: Request | Shrink }) => void,
  ) => void
  postMessage: (reply: Answer | ShrinkAnswer, moved?: ArrayBuffer[]) => void
}

const port = parentPort ?? (process as { parentPort?: Port }).parentPort
let held: Held | undefined
let finder: Finder | null | undefined

const skipped = (reason: SkipReason): Answer => ({ kind: 'skipped', reason })

async function readHead(path: string): Promise<Buffer> {
  const file = await open(path)
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(headSize), 0, headSize, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await file.close()
  }
}

function tooMuch(memory: number, room: number): Answer | undefined {
  if (memory > memoryLimit) return skipped('too-large')
  return memory > room ? { kind: 'needs', memory } : undefined
}

async function prepare(job: Job): Promise<Answer> {
  held = undefined
  const head = await readHead(job.path).catch(() => undefined)
  if (!head) return skipped('unreadable')
  if (head.length === 0) return skipped('empty')
  const first = identify(head)
  if (!first) return skipped('not-a-photo')
  if (first === 'video' || first === 'document') return skipped(first)
  const { size } = await stat(job.path)
  const copies = first === 'heic' || first === 'avif' ? 4 : 2
  const tooBig = tooMuch(size * copies, job.room)
  if (tooBig) return tooBig
  const bytes = await readFile(job.path).catch(() => undefined)
  if (!bytes) return skipped('unreadable')
  const kind = photoKind(bytes)
  if (!kind || kind === 'video' || kind === 'document') return skipped('not-a-photo')
  const source = await measure(bytes, kind).catch(() => undefined)
  const tooWide = source && tooMuch(bytes.length * copies + source.decoded, job.room)
  if (tooWide) return tooWide
  held = { job, bytes, source }
  return { kind: 'found', fingerprint: createHash('sha256').update(bytes).digest('hex') }
}

const beside = (path: string | undefined) =>
  path ? readSideFile(path).catch(() => null) : Promise.resolve(null)

function dateBeside(time: unknown): string | null {
  const seconds = String(time)
  return /^-?\d{1,12}$/.test(seconds)
    ? dateInPhoto(new Date(Number(seconds) * 1000).toISOString(), 'Z')
    : null
}

async function dated(
  job: Job,
  inPhoto: string | null,
  time: unknown,
): Promise<Pick<Prepared, 'takenAt' | 'dateFrom'>> {
  if (inPhoto) return { takenAt: inPhoto, dateFrom: 'photo' }
  const inSideFile = dateBeside(time)
  if (inSideFile) return { takenAt: inSideFile, dateFrom: 'sidecar' }
  const named = dateInName(job.name)
  if (named) return { takenAt: named, dateFrom: 'filename' }
  const { mtime } = await stat(job.path)
  return { takenAt: mtime.toISOString(), dateFrom: 'file' }
}

async function finish({ job, bytes, source }: Held): Promise<Answer> {
  if (!source) return skipped('damaged')
  const { kind, width, height } = source
  if (kind === 'raw' && Math.max(width, height) < smallestRawPreview) return skipped('raw-preview')
  const picture = (await upright(source)).resize(previewSize, previewSize, {
    fit: 'inside',
    withoutEnlargement: true,
  })
  const { hasAlpha } = await sharp(bytes)
    .metadata()
    .catch(() => ({ hasAlpha: false }))
  const save = (from: Sharp) =>
    (hasAlpha ? from.webp({ quality: 85 }) : from.jpeg({ quality: 85 })).toBuffer()
  const preview = await save(picture)
  const thumbnail = await save(
    sharp(preview).resize(thumbnailSize, thumbnailSize, {
      fit: 'inside',
      withoutEnlargement: true,
    }),
  )
  const { takenAt, ...rest } = await details(source)
  const side = await beside(job.sidecar)
  const description = typeof side?.description === 'string' ? side.description.trim() : ''
  return {
    kind: 'done',
    ...rest,
    caption: rest.caption || description.slice(0, longestCaption),
    ...(await dated(job, takenAt, side?.photoTakenTime?.timestamp)),
    width,
    height,
    fromRawPreview: kind === 'raw',
    original: bytes,
    preview,
    thumbnail,
  }
}

async function shrink({ shrink: bytes, longestSide }: Shrink): Promise<ShrinkAnswer> {
  const { data, info } = await sharp(bytes)
    .autoOrient()
    .resize(longestSide, longestSide, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .toColorspace('srgb')
    .jpeg({ quality: 80 })
    .toBuffer({ resolveWithObject: true })
  return { kind: 'small', bytes: data, width: info.width, height: info.height }
}

function faceFinder(): Finder | null {
  try {
    finder ??= loadFinder()
  } catch {
    finder = null
  }
  return finder
}

async function answer(request: Request | Shrink): Promise<Answer | ShrinkAnswer> {
  if (typeof request === 'object' && 'shrink' in request) {
    return shrink(request).catch(() => skipped('damaged'))
  }
  if (request !== 'go' && 'preview' in request) {
    note('look')
    const found = faceFinder()
    note(`finder ${Boolean(found)}`)
    void sharp(request.preview).metadata().then(() => note('metadata'))
    return analysePicture(request.preview, found).then(
      (measured) => ({ kind: 'analysed', ...measured }),
      () => skipped('damaged'),
    )
  }
  if (request !== 'go') return prepare(request).catch(() => skipped('unreadable'))
  const current = held
  held = undefined
  return current ? finish(current).catch(() => skipped('damaged')) : skipped('damaged')
}

const note = (words: string) => { if (process.env.PROBE) appendFileSync(process.env.PROBE, `${Date.now()} worker ${process.pid} ${parentPort ? 'thread' : 'process'} ${words}\n`) }
note('loaded')
sharp.concurrency(1)
sharp.cache(false)
const inner = process.env.PROBE_THREAD && !parentPort ? new Worker(import.meta.filename) : undefined
inner?.on('message', (reply) => port?.postMessage(reply))
port?.on('message', async (message) => {
  const request = typeof message === 'object' && 'data' in message ? message.data : message
  if (inner) { inner.postMessage(request); return }
  note('asked')
  const reply = await answer(request)
  note(`answered ${reply.kind}`)
  const moved = reply.kind === 'done' ? [reply.original.buffer as ArrayBuffer] : []
  port.postMessage(reply, moved)
})
