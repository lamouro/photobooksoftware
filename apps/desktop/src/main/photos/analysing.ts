import { type Id, isAnalysed, type PhotoAnalysis } from '@photobook/core'
import { type AnalyseOptions, analysePhotos } from '@photobook/photos'
import type { AnalysisProgress, PhotoChanges } from '../../shared/photos.ts'
import type { BookSession } from '../books/session.ts'

type Options = {
  worker: AnalyseOptions['worker']
  signal: AbortSignal
  ready: () => Promise<void> | undefined
  onAnalysed: (changes: PhotoChanges, progress: AnalysisProgress) => void
}

const batchTime = 250

export async function analyseBook(
  session: BookSession,
  { onAnalysed, ...options }: Options,
): Promise<Id[]> {
  const photos = Object.values(session.book.photos).filter((photo) => !isAnalysed(photo))
  let waiting: PhotoChanges = {}
  let done = 0
  let sentAt = Date.now()
  const send = () => {
    onAnalysed(waiting, { done, total: photos.length })
    waiting = {}
    sentAt = Date.now()
  }
  const { failed } = await analysePhotos(photos, {
    ...options,
    read: ({ fingerprint }) => session.photos.read(fingerprint, 'preview') ?? null,
    save: (photoId: Id, analysis: PhotoAnalysis) => {
      waiting[photoId] = { analysis }
      done += 1
      if (Date.now() - sentAt >= batchTime) send()
    },
  })
  send()
  return failed
}
