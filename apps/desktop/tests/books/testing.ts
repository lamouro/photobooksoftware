import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, type Book, type Command, difference } from '@photobook/core'
import { onTestFinished } from 'vitest'
import type { NotOpened } from '../../src/shared/books.ts'
import {
  BookSession,
  createBookFile,
  openBook,
  type Settings,
} from '../../src/main/books/session.ts'

export function temporaryFolder(): string {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'photo-book-')))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }))
  return folder
}

export type Desk = {
  settings: Settings
  clock: { now: number }
  opened: (result: Promise<BookSession | NotOpened>) => Promise<BookSession>
  create: (book: Book) => Promise<BookSession>
  open: (path: string) => Promise<BookSession>
}

export function desk(): Desk {
  const folder = temporaryFolder()
  const clock = { now: Date.now() }
  const settings: Settings = {
    booksFolder: join(folder, 'Photo Books'),
    backupsFolder: join(folder, 'Backups'),
    version: '1.0.0',
    now: () => clock.now,
  }
  const sessions: BookSession[] = []
  onTestFinished(() => sessions.forEach((session) => session.close()))
  const opened: Desk['opened'] = async (result) => {
    const session = await result
    if (!(session instanceof BookSession)) throw new Error(`Not opened: ${session.reason}`)
    sessions.push(session)
    return session
  }
  return {
    settings,
    clock,
    opened,
    create: (book) => opened(createBookFile(book, settings)),
    open: (path) => opened(openBook(path, settings)),
  }
}

export function run(session: BookSession, commands: Command[]) {
  const next = applyCommands(session.book, commands)
  return session.save(difference(session.book, next))
}

export const rename = (title: string): Command[] => [{ type: 'changeBook', values: { title } }]

export const design = ({ id: _id, changedAt: _changedAt, ...rest }: Book) => rest
