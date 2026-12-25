import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { basename } from 'node:path'
import type { Id, Photo, PhotoSource } from '@photobook/core'
import { gather } from './gather.ts'
import { Helper } from './helper.ts'
import { Memory } from './memory.ts'
import type { Answer, ImportProgress, Prepared, SkipReason } from './messages.ts'

export type ImportedPhoto = Pick<
  Prepared,
  'original' | 'preview' | 'thumbnail' | 'fromRawPreview'
> & { photo: Photo; tooSmallToPrint: boolean }

type Ending =
  | { kind: 'added'; photoId: Id; fingerprint: string }
  | { kind: 'duplicate'; fingerprint: string }
  | { kind: 'skipped'; reason: SkipReason }
  | { kind: 'cancelled' }

export type Outcome = Ending & { path: string }

export type ImportOptions = {
  worker: string | URL
  add: (photo: ImportedPhoto) => unknown
  has: (fingerprint: string) => boolean | Promise<boolean>
  sourceKind?: PhotoSource
  keepDuplicates?: boolean
  signal?: AbortSignal
  onProgress?: (progress: ImportProgress) => void
  timeLimit?: number
}

export type ImportResult = { outcomes: Outcome[]; counts: Record<Outcome['kind'], number> }

const mostWorkers = 4
const memoryLimit = 1024 ** 3
const freshWorkerAbove = memoryLimit / 4
const shortestPrintSide = 200
const smallestCloudFile = 4096
const twoMinutes = 120_000
const outOfTurn = 'The worker answered out of turn'

async function isOnlyInCloud(path: string): Promise<boolean> {
  const about = await stat(path).catch(() => undefined)
  return about?.blocks === 0 && about.size >= smallestCloudFile
}

export async function importPhotos(paths: string[], options: ImportOptions): Promise<ImportResult> {
  const { sourceKind = 'file', keepDuplicates = false, timeLimit = twoMinutes } = options
  const { files, unreadable, sidecars } = await gather(paths)
  const failure = new AbortController()
  const stop = AbortSignal.any([failure.signal, ...(options.signal ? [options.signal] : [])])
  const memory = new Memory(memoryLimit)
  const queue = files.values()
  const waiting = new Map<string, boolean>()
  const claims = new Map<string, Promise<Ending>>()
  const endings = new Map<string, Ending>(
    unreadable.map((path) => [path, { kind: 'skipped', reason: 'unreadable' }]),
  )
  const all = [...unreadable, ...files]

  function report(): void {
    const [oldest] = waiting
    options.onProgress?.({
      done: endings.size,
      total: all.length,
      name: oldest ? basename(oldest[0]) : '',
      waiting: oldest?.[1] ?? false,
    })
  }

  async function add(helper: Helper, path: string, fingerprint: string): Promise<Ending> {
    const answer = await helper.ask('go', timeLimit)
    if (answer.kind === 'found' || answer.kind === 'analysed') throw new Error(outOfTurn)
    if (answer.kind !== 'done') return answer
    const { kind: _done, original, preview, thumbnail, fromRawPreview, ...facts } = answer
    const photo: Photo = {
      id: randomUUID(),
      fingerprint,
      name: basename(path),
      sourceKind,
      sourcePath: sourceKind === 'file' ? path : null,
      ...facts,
      favorite: false,
      hidden: false,
      analysis: null,
    }
    const tooSmallToPrint = Math.min(photo.width, photo.height) < shortestPrintSide
    await options.add({ photo, original, preview, thumbnail, fromRawPreview, tooSmallToPrint })
    return { kind: 'added', photoId: photo.id, fingerprint }
  }

  async function settle(
    helper: Helper,
    path: string,
    { fingerprint, memory: needed }: Extract<Answer, { kind: 'found' }>,
  ): Promise<Ending> {
    if (!keepDuplicates && (await options.has(fingerprint)))
      return { kind: 'duplicate', fingerprint }
    const release = await memory.take(needed)
    try {
      return await add(helper, path, fingerprint)
    } finally {
      if (needed > freshWorkerAbove) await helper.close()
      release()
    }
  }

  async function handle(helper: Helper, path: string): Promise<Ending> {
    waiting.set(path, await isOnlyInCloud(path))
    report()
    const job = { path, name: basename(path), sidecar: sidecars.get(path) }
    const answer = await helper.ask(job)
    if (answer.kind === 'done' || answer.kind === 'analysed') throw new Error(outOfTurn)
    if (answer.kind !== 'found') return answer
    waiting.set(path, false)
    const { fingerprint } = answer
    if (keepDuplicates) return settle(helper, path, answer)
    const claim = claims.get(fingerprint)
    if (claim) {
      const twin = await claim
      return twin.kind === 'added' ? { kind: 'duplicate', fingerprint } : twin
    }
    const ending = settle(helper, path, answer)
    claims.set(fingerprint, ending)
    return ending
  }

  async function lane(helper: Helper): Promise<void> {
    for (const path of queue) {
      if (stop.aborted) return
      const ending = await handle(helper, path)
      waiting.delete(path)
      endings.set(path, ending)
      report()
    }
  }

  const count = Math.min(mostWorkers, Math.max(1, availableParallelism() - 1), files.length)
  const helpers = Array.from({ length: count }, () => new Helper(options.worker, stop))
  try {
    await Promise.all(helpers.map(lane))
  } finally {
    failure.abort()
    await Promise.all(helpers.map((helper) => helper.close()))
  }
  const counts = { added: 0, duplicate: 0, skipped: 0, cancelled: 0 }
  const outcomes = all.map((path): Outcome => {
    const ending = endings.get(path) ?? { kind: 'cancelled' }
    counts[ending.kind]++
    return { path, ...ending }
  })
  return { outcomes, counts }
}
