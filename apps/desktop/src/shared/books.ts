import type { Book, BookSpec, Change, Id, SaveReply } from '@photobook/core'

export type Viewing = 'inUse' | 'cannotWrite'
export type Backup = { takenAt: number; changedAt: number; pages: number }

export type OpenedBook = {
  opened: true
  sessionId: Id
  name: string
  book: Book
  viewing: Viewing | null
  lowSpace: boolean
  crashedAt: string | null
  recovered: { damagedName: string; backupAt: number } | null
  lostPhotos: string[]
}
export type NotOpened =
  | { opened: false; reason: 'missing' | 'notABook' | 'damaged' | 'cannotOpen' | 'full' }
  | { opened: false; reason: 'newer'; version: string }
  | { opened: false; reason: 'alreadyOpen'; sessionId: Id }
export type OpenReply = OpenedBook | NotOpened

export type MovedReply = SaveReply & { name?: string; lostPhotos?: string[] }

export type BookStart = 'draft'
export type HomePlace = 'new-book'
export type NewBook = { spec: BookSpec; title: string; author: string }

export const bookChannels = {
  create: 'books:create',
  choose: 'books:choose',
  save: 'books:save',
  saveElsewhere: 'books:save-elsewhere',
  findAgain: 'books:find-again',
  saveCompleteCopy: 'books:save-complete-copy',
  backups: 'books:backups',
  backup: 'books:backup',
  restore: 'books:restore',
  compact: 'books:compact',
  close: 'books:close',
  copyWith: 'books:copy-with',
  show: 'books:show',
  current: 'books:current',
  putCover: 'books:put-cover',
  showHome: 'books:show-home',
  closing: 'books:closing',
  mayClose: 'books:may-close',
} as const

export type BooksBridge = {
  create: (choices: NewBook) => Promise<OpenReply>
  choose: () => Promise<OpenReply | null>
  save: (sessionId: Id, change: Change) => Promise<SaveReply>
  saveElsewhere: (sessionId: Id, change: Change) => Promise<MovedReply | null>
  findAgain: (sessionId: Id, change: Change) => Promise<SaveReply | null>
  saveCompleteCopy: (sessionId: Id) => Promise<MovedReply | null>
  backups: (sessionId: Id) => Promise<Backup[]>
  backup: (sessionId: Id, takenAt: number) => Promise<Book | null>
  restore: (sessionId: Id, takenAt: number) => Promise<OpenReply>
  compact: (sessionId: Id) => Promise<{ freed: number; kept: number }>
  close: (sessionId: Id) => Promise<void>
  copyWith: (sessionId: Id, change: Change, name: string) => Promise<OpenReply>
  show: (sessionId: Id, start?: BookStart | null) => Promise<void>
  current: () => Promise<OpenedBook | null>
  putCover: (sessionId: Id, picture: Uint8Array | null) => Promise<void>
  showHome: (place?: HomePlace | null) => Promise<void>
  onClosing: (saveAll: () => Promise<boolean>) => void
}
