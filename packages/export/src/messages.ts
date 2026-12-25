import type { Book, BookSpec } from '@photobook/core'
import type { FontFace } from '@photobook/text'
import type { PdfPart, PdfReport } from './check-pdf.ts'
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
  | { kind: 'ebook'; range: PageRange | null }
  | { kind: 'wall'; format: 'pdf' }
  | { kind: 'wall'; format: 'tiff' | 'jpg' }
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
export type CheckJob = { path: string; spec: BookSpec; part: PdfPart }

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
  | { kind: 'report'; report: PdfReport }
  | { kind: 'table'; table: Uint8Array }
  | ({ kind: 'failed' } & Failure)
