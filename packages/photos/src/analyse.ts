import { availableParallelism } from 'node:os'
import { type Id, isAnalysed, type Photo, type PhotoAnalysis } from '@photobook/core'
import { Helper, type StartThread } from './helper.ts'

export type AnalyseOptions = {
  worker: StartThread
  read: (photo: Photo) => Promise<Uint8Array | null> | Uint8Array | null
  save: (photoId: Id, analysis: PhotoAnalysis) => unknown
  ready?: () => Promise<void> | undefined
  signal?: AbortSignal
}

const mostWorkers = 2
const photosPerHelper = 50
const timeLimit = 30_000
const mostMissed = 5

export async function analysePhotos(
  photos: Photo[],
  { worker, read, save, ready, signal = new AbortController().signal }: AnalyseOptions,
): Promise<{ analysed: number; failed: Id[] }> {
  const waiting = photos.filter((photo) => !isAnalysed(photo))
  const queue = waiting.values()
  const failed: Id[] = []
  let analysed = 0
  let missed = 0

  async function lane(helper: Helper): Promise<void> {
    let asked = 0
    for (const photo of queue) {
      await ready?.()
      if (signal.aborted) return
      if (missed >= mostMissed) {
        failed.push(photo.id)
        continue
      }
      if (asked++ % photosPerHelper === 0) await helper.close()
      const preview = await read(photo)
      const answer = preview && (await helper.ask({ preview }, timeLimit))
      if (answer?.kind === 'cancelled') return
      if (answer?.kind !== 'analysed') {
        failed.push(photo.id)
        if (preview) missed++
        continue
      }
      missed = 0
      const { kind: _kind, ...analysis } = answer
      await save(photo.id, analysis)
      analysed++
    }
  }

  const count = Math.min(mostWorkers, Math.max(1, availableParallelism() - 1), waiting.length)
  const helpers = Array.from({ length: count }, () => new Helper(worker, signal))
  try {
    await Promise.all(helpers.map(lane))
  } finally {
    await Promise.all(helpers.map((helper) => helper.close()))
  }
  return { analysed, failed }
}
