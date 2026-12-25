import type { Photo, PhotoAnalysis } from '@photobook/core'

export type SkipReason =
  | 'unreadable'
  | 'empty'
  | 'damaged'
  | 'not-a-photo'
  | 'video'
  | 'document'
  | 'raw-preview'
  | 'too-large'
  | 'link'

export type ImportProgress = { done: number; total: number; name: string; waiting: boolean }

export type Job = { path: string; name: string; sidecar: string | undefined; room: number }

export type Prepared = Pick<
  Photo,
  | 'takenAt'
  | 'dateFrom'
  | 'location'
  | 'caption'
  | 'rating'
  | 'width'
  | 'height'
  | 'camera'
  | 'tags'
> & {
  fromRawPreview: boolean
  original: Uint8Array
  preview: Uint8Array
  thumbnail: Uint8Array
}

type Measured = Omit<PhotoAnalysis, 'faces'>

export type Answer =
  | { kind: 'skipped'; reason: SkipReason }
  | { kind: 'needs'; memory: number }
  | { kind: 'found'; fingerprint: string }
  | ({ kind: 'done' } & Prepared)
  | ({ kind: 'analysed' } & Measured)

export type Request = Job | { preview: Uint8Array } | 'go'
