import { existsSync, mkdirSync, mkdtempSync, rmdirSync, renameSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { Book } from '@photobook/core'
import { bundledFaces, type FontFace, Fonts } from '@photobook/text'
import type { Failure, Job, Message, PhotoKind, Profile, Written } from './messages.ts'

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
  const name = title
    .replaceAll(/[^\p{L}\p{N} _,()'&-]+/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim()
  return /^(con|prn|aux|nul|com\d|lpt\d)?$/i.test(name) ? `Book ${name}`.trim() : name
}

function freeNames(folder: string, names: string[]): string[] {
  for (let count = 1; ; count++) {
    const numbered = names.map((name) =>
      count === 1 ? name : name.replace(/(\.pdf)?$/, (end) => ` (${count})${end}`),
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
        } else {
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

async function runExport(
  kind: Job['kind'],
  request: ExportRequest,
  embedPhotos: boolean,
): Promise<ExportResult> {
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
  await fonts.load(book.styles, Object.values(book.stories), async (name) => {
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
      kind,
      book,
      name,
      folder: temporary,
      faces: fonts.faces,
      fonts: loaded,
      profiles: { cmyk, rgb: await asset('srgb.icc') },
      script: (await asset('illustrator.js')).toString('utf8'),
      embedPhotos,
    }
    const finished = await ask(job, request)
    if (finished.kind !== 'done') result = finished
    else if (!signal?.aborted) {
      const { files } = finished
      const names = kind === 'print' ? files.map((each) => each.file) : [`${name} for Illustrator`]
      const sources = kind === 'print' ? names.map((each) => join(temporary, each)) : [temporary]
      const paths = freeNames(folder, names).map((each) => join(folder, each))
      sources.forEach((source, index) => renameSync(source, paths[index] ?? source))
      const coverLeftOut = !files.some((each) => each.file === 'cover.pdf')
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

export const exportPrint = (request: ExportRequest): Promise<ExportResult> =>
  runExport('print', request, false)

export const exportForIllustrator = (
  request: ExportRequest & { embedPhotos?: boolean },
): Promise<ExportResult> => runExport('illustrator', request, request.embedPhotos ?? false)
