import { availableParallelism } from 'node:os'
import type { Id, Photo, PhotoAnalysis } from '@photobook/core'
import { Helper } from './helper.ts'

export type AnalyseOptions = {
  worker: string | URL
  read: (photo: Photo) => Promise<Uint8Array | null> | Uint8Array | null
  save: (photoId: Id, analysis: PhotoAnalysis) => unknown
  ready?: () => Promise<void> | undefined
  signal?: AbortSignal
}

const mostWorkers = 4
const timeLimit = 30_000

export async function analysePhotos(
  photos: Photo[],
  { worker, read, save, ready, signal = new AbortController().signal }: AnalyseOptions,
): Promise<{ analysed: number; failed: Id[] }> {
  const waiting = photos.filter(({ analysis }) => !analysis)
  const queue = waiting.values()
  const failed: Id[] = []
  let analysed = 0

  async function lane(helper: Helper): Promise<void> {
    for (const photo of queue) {
      await ready?.()
      if (signal.aborted) return
      const preview = await read(photo)
      const answer = preview && (await helper.ask({ preview }, timeLimit))
      if (answer?.kind === 'cancelled') return
      if (answer?.kind !== 'analysed') {
        failed.push(photo.id)
        continue
      }
      const { sharpness, brightness, lookalike } = answer
      await save(photo.id, { sharpness, brightness, lookalike, faces: [] })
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
