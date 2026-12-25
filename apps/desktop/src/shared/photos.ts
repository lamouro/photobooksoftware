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
export type SourceState = { missing: Id[]; changed: Id[] }
export type PhotoChanges = Record<Id, Partial<Photo>>

export const photoChannels = {
  choose: 'photos:choose',
  add: 'photos:add',
  cancel: 'photos:cancel',
  progress: 'photos:progress',
  added: 'photos:added',
  check: 'photos:check',
  find: 'photos:find',
  update: 'photos:update',
} as const

export type PhotosBridge = {
  choose: (sessionId: Id, kind: 'files' | 'folder') => Promise<ImportSummary | null>
  addDropped: (sessionId: Id, files: File[]) => Promise<ImportSummary>
  cancel: (sessionId: Id) => Promise<void>
  check: (sessionId: Id) => Promise<SourceState>
  find: (sessionId: Id) => Promise<PhotoChanges | null>
  update: (sessionId: Id, photoId: Id) => Promise<Partial<Photo> | null>
  onProgress: (work: (progress: ImportProgress) => void) => () => void
  onAdded: (work: (photos: Photo[]) => void) => () => void
}
