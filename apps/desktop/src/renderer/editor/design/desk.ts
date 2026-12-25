import type { Book, Command, EditOptions, Id, Page, Spread, Unit } from '@photobook/core'

export type Desk = {
  book: Book
  sessionId: Id
  readOnly: boolean
  units: Unit
  spread: Spread
  spreadIndex: number
  page: Page
  commit: (commands: Command[], name: string, options?: EditOptions) => boolean
  latest: () => Book
  flush: () => Promise<boolean>
  open: (index: number) => void
  setPage: (pageId: Id) => void
  tell: (message: string) => void
}

export const sliding = (key: string): EditOptions => ({ merge: { key, pause: 1000 } })
