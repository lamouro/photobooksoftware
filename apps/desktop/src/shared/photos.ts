import type { Id, Photo, SaveFailure } from '@photobook/core'
import type { ImportProgress, SkipReason } from '@photobook/photos/messages'

export type { ImportProgress, SkipReason }
export type ImportSummary = {
  added: number
  duplicates: number
  skipped: { name: string; reason: SkipReason }[]
  cancelled: number
  failure: SaveFailure | null
  photoIds: Id[]
  albums: { name: string; photoIds: Id[] }[]
  sentIds: Id[]
  lastPhotos: Photo[]
}
export const nothingAdded = (): ImportSummary => ({
  added: 0,
  duplicates: 0,
  skipped: [],
  cancelled: 0,
  failure: null,
  photoIds: [],
  albums: [],
  sentIds: [],
  lastPhotos: [],
})
export type SourceState = { missing: Id[]; changed: Id[]; unchecked: Id[] }
export type PhotoChanges = Record<Id, Partial<Photo>>
export type AnalysisProgress = { done: number; total: number }

export const photoChannels = {
  choose: 'photos:choose',
  add: 'photos:add',
  cancel: 'photos:cancel',
  progress: 'photos:progress',
  added: 'photos:added',
  check: 'photos:check',
  find: 'photos:find',
  update: 'photos:update',
  analyse: 'photos:analyse',
  analysed: 'photos:analysed',
  hold: 'photos:hold',
} as const

export type PhotosBridge = {
  choose: (sessionId: Id, kind: 'files' | 'folder') => Promise<ImportSummary | null>
  addDropped: (sessionId: Id, files: File[]) => Promise<ImportSummary>
  cancel: (sessionId: Id) => Promise<void>
  check: (sessionId: Id) => Promise<SourceState>
  find: (sessionId: Id) => Promise<PhotoChanges | null>
  update: (sessionId: Id, photoId: Id) => Promise<Partial<Photo> | null>
  analyse: (sessionId: Id) => Promise<Id[]>
  hold: (sessionId: Id, isHeld: boolean) => Promise<void>
  onAnalysed: (
    work: (result: { changes: PhotoChanges; progress: AnalysisProgress }) => void,
  ) => () => void
  onProgress: (work: (progress: ImportProgress) => void) => () => void
  onAdded: (work: (photos: Photo[]) => void) => () => void
}
