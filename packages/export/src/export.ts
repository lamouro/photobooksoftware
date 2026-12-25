import { existsSync, mkdirSync, mkdtempSync, rmdirSync, renameSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { type Book, shorten } from '@photobook/core'
import { bundledFaces, type FontFace, Fonts } from '@photobook/text'
import { type PdfReport, tooComplex } from './check-pdf.ts'
import type {
  CheckJob,
  Failure,
  HomeLayout,
  Job,
  Message,
  PageRange,
  PhotoKind,
  Profile,
  ProofJob,
  Task,
  Written,
} from './messages.ts'
import { stylesFor } from './share.ts'

export type ExportParts = { worker: string | URL; assets: string; fonts: string }
export type ExportRequest = {
  book: Book
  folder: string
  parts: ExportParts
  readPhoto: (
    fingerprint: string,
    kind: PhotoKind,
  ) => Uint8Array | null | undefined | Promise<Uint8Array | null | undefined>
  installedFonts?: { faces: FontFace[]; read: (file: string) => Promise<Uint8Array> }
  profile?: { bytes: Uint8Array; name: string }
  signal?: AbortSignal
  onProgress?: (progress: { done: number; total: number }) => void
}
export type ExportResult =
  | { kind: 'done'; paths: string[]; files: Written[]; coverLeftOut: boolean }
  | { kind: 'cancelled' }
  | ({ kind: 'failed' } & Failure)

type Finished = Extract<Message, { kind: 'done' | 'failed' }> | { kind: 'cancelled' }

const largestProfile = 8_000_000
const bundledProfile = {
  file: 'gracol-tr006-coated.icc',
  name: 'GRACoL TR006 Coated',
  condition: 'CGATS TR 006',
  registry: 'http://www.color.org',
}

function isPrinterProfile(bytes: Uint8Array): boolean {
  const header = Buffer.from(bytes.subarray(0, 40)).toString('latin1')
  const isKnown = header.slice(12, 20) === 'prtrCMYK' && header.slice(36, 40) === 'acsp'
  return isKnown && bytes[8] === 2 && bytes.length <= largestProfile
}

function fileName(title: string): string {
  const words = title
    .replaceAll(/[^\p{L}\p{N} _,()'&-]+/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
  const name = shorten(words, 80).trim()
  return /^(con|prn|aux|nul|com\d|lpt\d)?$/i.test(name) ? `Book ${name}`.trim() : name
}

function freeNames(folder: string, names: string[]): string[] {
  for (let count = 1; ; count++) {
    const numbered = names.map((name) =>
      count === 1
        ? name
        : name.replace(/(\.(?:pdf|txt|epub|jpg|tiff))?$/, (end) => ` (${count})${end}`),
    )
    if (!numbered.some((name) => existsSync(join(folder, name)))) return numbered
  }
}

async function ask(job: Job, request: ExportRequest): Promise<Finished> {
  const { book, parts, readPhoto, signal, onProgress } = request
  const worker = new Worker(parts.worker, { workerData: job })
  try {
    return await new Promise<Finished>((finish, fail) => {
      const cancel = () => finish({ kind: 'cancelled' })
      if (signal?.aborted) cancel()
      signal?.addEventListener('abort', cancel, { once: true })
      worker.on('error', fail)
      worker.on('exit', () => fail(new Error('The export ended early')))
      worker.on('message', (message: Message) => {
        if (message.kind === 'done' || message.kind === 'failed') finish(message)
        else if (message.kind === 'progress') {
          onProgress?.({ done: message.done, total: message.total })
        } else if (message.kind === 'photo') {
          const { fingerprint = '' } = book.photos[message.photoId] ?? {}
          void Promise.resolve()
            .then(() => readPhoto(fingerprint, message.want))
            .then((bytes) => worker.postMessage(bytes ?? null))
            .catch(fail)
        }
      })
    })
  } finally {
    await worker.terminate()
  }
}

async function runExport(request: ExportRequest, task: Task): Promise<ExportResult> {
  const { book, folder, parts, installedFonts, profile, signal } = request
  if (profile && !isPrinterProfile(profile.bytes)) {
    return { kind: 'failed', reason: 'profile', detail: profile.name }
  }
  const asset = (file: string) => readFile(join(parts.assets, file))
  const { file, ...bundled } = bundledProfile
  const cmyk: Profile = profile
    ? { ...profile, condition: 'Custom', registry: null }
    : { ...bundled, bytes: await asset(file) }
  const installed = (installedFonts?.faces ?? []).filter(({ noEmbedding }) => !noEmbedding)
  const loaded: Job['fonts'] = {}
  const fonts = new Fonts([...bundledFaces, ...installed])
  await fonts.load(stylesFor(book, task), Object.values(book.stories), async (name) => {
    const isInstalled = installed.some((face) => face.file === name)
    const bytes =
      isInstalled && installedFonts
        ? await installedFonts.read(name)
        : await readFile(join(parts.fonts, name))
    loaded[name] = bytes
    return bytes
  })
  const name = fileName(book.title)
  const isNew = !existsSync(folder)
  let temporary = ''
  let result: ExportResult = { kind: 'cancelled' }
  try {
    mkdirSync(folder, { recursive: true })
    temporary = mkdtempSync(join(folder, '.exporting-'))
    const job: Job = {
      task,
      book,
      name,
      folder: temporary,
      faces: fonts.faces,
      fonts: loaded,
      profiles: { cmyk, rgb: await asset('srgb.icc') },
      script: (await asset('illustrator.js')).toString('utf8'),
    }
    const finished = await ask(job, request)
    if (finished.kind !== 'done') result = finished
    else if (!signal?.aborted) {
      const { files } = finished
      const notes = task.kind === 'print' && task.notes !== null ? ['order-notes.txt'] : []
      const made = [...files.map((each) => each.file), ...notes]
      const names = {
        print: made,
        share: [`${name}.pdf`],
        ebook: [`${name}.epub`],
        illustrator: [`${name} for Illustrator`],
        wall: made,
        pictures: [`${name} pictures`],
        home: [`${name} sheets`],
      }[task.kind]
      const areFiles = ['print', 'share', 'ebook', 'wall'].includes(task.kind)
      const sources = areFiles ? made.map((each) => join(temporary, each)) : [temporary]
      const paths = freeNames(folder, names).map((each) => join(folder, each))
      sources.forEach((source, index) => renameSync(source, paths[index] ?? source))
      const wantsCover = task.kind === 'print' || task.kind === 'illustrator'
      const coverLeftOut = wantsCover && !files.some((each) => each.file === 'cover.pdf')
      result = { kind: 'done', paths, files, coverLeftOut }
    }
  } catch (error) {
    const { code = '', message } = error as NodeJS.ErrnoException
    const reason = { ENOSPC: 'full' as const, '': 'broken' as const }[code] ?? 'cannotWrite'
    result = { kind: 'failed', reason, detail: message }
  }
  if (temporary) rmSync(temporary, { recursive: true, force: true, maxRetries: 10 })
  if (isNew && result.kind !== 'done') {
    try {
      rmdirSync(folder)
    } catch {
      return result
    }
  }
  return result
}

type Ranged = ExportRequest & { range?: PageRange | null }

export const exportPrint = (request: ExportRequest & { notes?: string }): Promise<ExportResult> =>
  runExport(request, { kind: 'print', notes: request.notes ?? null })

export const exportForIllustrator = (
  request: Ranged & { embedPhotos?: boolean },
): Promise<ExportResult> => {
  const { embedPhotos = false, range = null } = request
  return runExport(request, { kind: 'illustrator', embedPhotos, range })
}

export const exportShared = (
  request: Ranged & { spreads: boolean; watermark: string },
): Promise<ExportResult> => {
  const { spreads, watermark, range = null } = request
  return runExport(request, { kind: 'share', spreads, watermark: watermark.trim(), range })
}

export const exportPictures = (
  request: Ranged & { spreads: boolean; format: 'jpg' | 'png'; density: number },
): Promise<ExportResult> => {
  const { spreads, format, density, range = null } = request
  return runExport(request, { kind: 'pictures', spreads, format, density, range })
}

export const exportWall = (
  request: ExportRequest & { format: 'pdf' | 'tiff' | 'jpg' },
): Promise<ExportResult> => runExport(request, { kind: 'wall', format: request.format })

export const exportEbook = (request: Ranged): Promise<ExportResult> =>
  runExport(request, { kind: 'ebook', range: request.range ?? null })

export const exportHomeSheets = (request: Ranged & { layout: HomeLayout }): Promise<ExportResult> =>
  runExport(request, { kind: 'home', layout: request.layout, range: request.range ?? null })

const checkTime = 60_000
const checkMemory = 1024

export async function checkPdfFile(
  parts: ExportParts,
  job: CheckJob,
  timeout = checkTime,
): Promise<PdfReport> {
  const worker = new Worker(parts.worker, {
    workerData: job,
    resourceLimits: { maxOldGenerationSizeMb: checkMemory },
  })
  const stop = AbortSignal.timeout(timeout)
  try {
    return await new Promise((finish, fail) => {
      stop.addEventListener('abort', () => finish(tooComplex), { once: true })
      worker.on('error', (error: NodeJS.ErrnoException) =>
        error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? finish(tooComplex) : fail(error),
      )
      worker.on('exit', () => fail(new Error('The PDF check ended early')))
      worker.on('message', (message: Message) => {
        if (message.kind === 'report') finish(message.report)
        else if (message.kind === 'failed') fail(new Error(message.reason))
      })
    })
  } finally {
    await worker.terminate()
  }
}

export async function printColors(
  parts: ExportParts,
  profile?: ExportRequest['profile'],
): Promise<Uint8Array> {
  const job: ProofJob = {
    profile: profile?.bytes ?? (await readFile(join(parts.assets, bundledProfile.file))),
  }
  const worker = new Worker(parts.worker, { workerData: job })
  try {
    return await new Promise((finish, fail) => {
      worker.on('error', fail)
      worker.on('exit', () => fail(new Error('The colors could not be read')))
      worker.on('message', (message: Message) => {
        if (message.kind === 'table') finish(message.table)
        else if (message.kind === 'failed') fail(new Error(message.reason))
      })
    })
  } finally {
    await worker.terminate()
  }
}
