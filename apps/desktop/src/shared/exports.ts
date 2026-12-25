import type { Id } from '@photobook/core'
import type { ExportResult, HomeLayout, PageRange } from '@photobook/export'

export type { HomeLayout, PageRange }

export type ExportChoices =
  | { kind: 'print'; cover: boolean }
  | { kind: 'illustrator'; range: PageRange | null; embedPhotos: boolean }
  | { kind: 'share'; range: PageRange | null; spreads: boolean; watermark: string }
  | {
      kind: 'pictures'
      range: PageRange | null
      spreads: boolean
      format: 'jpg' | 'png'
      density: number
    }
  | { kind: 'ebook'; range: PageRange | null }
  | { kind: 'wall'; format: 'pdf' | 'tiff' | 'jpg' }
  | { kind: 'copy' }
export type HomeChoices = { layout: HomeLayout; range: PageRange | null }

type ExportFailure =
  Extract<ExportResult, { kind: 'failed' }> extends infer Failed
    ? Failed extends { kind: 'failed' }
      ? Omit<Failed, 'kind'>
      : never
    : never
export type ExportReply =
  | { kind: 'done'; names: string[]; folder: string; coverLeftOut: boolean; lostPhotos: string[] }
  | { kind: 'cancelled' }
  | ({ kind: 'failed' } & ExportFailure)
export type PrintReply = Exclude<ExportReply, { kind: 'done' }> | { kind: 'printed' }

export type ExportProgress = { done: number; total: number }

export const exportChannels = {
  missingOriginals: 'exports:missing-originals',
  printColors: 'exports:print-colors',
  folder: 'exports:folder',
  chooseFolder: 'exports:choose-folder',
  start: 'exports:start',
  cancel: 'exports:cancel',
  showFiles: 'exports:show-files',
  openUploadPage: 'exports:open-upload-page',
  printAtHome: 'exports:print-at-home',
  showFullScreen: 'exports:show-full-screen',
  progress: 'exports:progress',
} as const

export type ExportsBridge = {
  missingOriginals: (sessionId: Id) => Promise<Id[]>
  printColors: () => Promise<Uint8Array>
  folder: (sessionId: Id) => Promise<string>
  chooseFolder: (sessionId: Id) => Promise<string>
  start: (sessionId: Id, choices: ExportChoices) => Promise<ExportReply>
  cancel: (sessionId: Id) => Promise<void>
  showFiles: (sessionId: Id) => Promise<void>
  openUploadPage: () => Promise<void>
  printAtHome: (sessionId: Id, choices: HomeChoices) => Promise<PrintReply>
  showFullScreen: (isFull: boolean) => Promise<void>
  onProgress: (listener: (progress: ExportProgress) => void) => () => void
}
