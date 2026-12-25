import type { Book } from '@photobook/core'
import type { FontFace } from '@photobook/text'
import type { InspectionProblem } from './inspect.ts'

export type PhotoKind = 'original' | 'preview'
export type Profile = {
  bytes: Uint8Array
  name: string
  condition: string
  registry: string | null
}

export type PageRange = { from: number; to: number }
export type HomeLayout = 'fit' | 'booklet' | 'twoUp'
type Pages = { range: PageRange | null; spreads: boolean }
export type Task =
  | { kind: 'print'; notes: string | null }
  | { kind: 'illustrator'; range: PageRange | null; embedPhotos: boolean }
  | ({ kind: 'share'; watermark: string } & Pages)
  | ({ kind: 'pictures'; format: 'jpg' | 'png'; density: number } & Pages)
  | { kind: 'home'; range: PageRange | null; layout: HomeLayout }

export type Job = {
  task: Task
  book: Book
  name: string
  folder: string
  faces: FontFace[]
  fonts: Record<string, Uint8Array>
  profiles: { cmyk: Profile; rgb: Uint8Array }
  script: string
}
export type ProofJob = { profile: Uint8Array }

export type Failure =
  | { reason: 'missingPhoto'; photoId: string }
  | { reason: 'tooLarge'; file: string }
  | { reason: 'inspection'; file: string; problems: InspectionProblem[] }
  | { reason: 'profile' | 'full' | 'cannotWrite' | 'broken'; detail: string }

export type Written = {
  file: string
  quality: number
  lowestDensity: number | null
}

export type Message =
  | { kind: 'photo'; photoId: string; want: PhotoKind }
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'done'; files: Written[] }
  | { kind: 'table'; table: Uint8Array }
  | ({ kind: 'failed' } & Failure)
