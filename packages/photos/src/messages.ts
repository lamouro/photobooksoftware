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
  | 'unsafe'

export type ImportProgress = {
  done: number
  total: number
  name: string
  waiting: boolean
  unpacking?: boolean
}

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

type Skipped = { kind: 'skipped'; reason: SkipReason }
export type Answer =
  | Skipped
  | { kind: 'needs'; memory: number }
  | { kind: 'found'; fingerprint: string }
  | ({ kind: 'done' } & Prepared)
  | ({ kind: 'analysed' } & Measured)
export type Shrink = { shrink: Uint8Array; longestSide: number }
export type Small = { bytes: Uint8Array; width: number; height: number }
export type ShrinkAnswer = Skipped | ({ kind: 'small' } & Small)

export type Request = Job | { preview: Uint8Array } | 'go'
