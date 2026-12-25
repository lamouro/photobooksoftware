import {
  applyCommands,
  type Book,
  type Command,
  type EditOptions,
  type Id,
  type Page,
  type Spread,
  type Unit,
} from '@photobook/core'
import { spineLeftOff } from '@photobook/layouts'
import { text } from './text.ts'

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

export function spineNote(book: Book, commands: Command[]): string[] {
  const leftOff = spineLeftOff(book, applyCommands(book, commands))
  return leftOff ? [`${text.spineRemoved} ${text.leftOff[leftOff]}`] : []
}

export function commitCover(
  { book, commit, tell }: Pick<Desk, 'book' | 'commit' | 'tell'>,
  commands: Command[],
  name: string,
): boolean {
  if (!commit(commands, name)) return false
  const [note] = spineNote(book, commands)
  if (note) tell(note)
  return true
}
