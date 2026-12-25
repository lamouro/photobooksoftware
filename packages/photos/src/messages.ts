import type { Photo } from '@photobook/core'

export type SkipReason =
  | 'unreadable'
  | 'empty'
  | 'damaged'
  | 'not-a-photo'
  | 'video'
  | 'document'
  | 'raw-preview'
  | 'too-large'

export type Job = { path: string; name: string; sidecar: string | undefined }

export type Prepared = Pick<
  Photo,
  'takenAt' | 'dateFrom' | 'location' | 'caption' | 'rating' | 'width' | 'height'
> & {
  fromRawPreview: boolean
  original: Uint8Array
  preview: Uint8Array
  thumbnail: Uint8Array
}

export type Answer =
  | { kind: 'skipped'; reason: SkipReason }
  | { kind: 'found'; fingerprint: string; memory: number }
  | ({ kind: 'done' } & Prepared)

export type Request = Job | 'go'
