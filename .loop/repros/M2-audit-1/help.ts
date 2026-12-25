import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, type Book, type Command, difference } from '@photobook/core'
import { BookSession, createBookFile, openBook, type Settings } from '../../../apps/desktop/src/main/books/session.ts'

export function desk(folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'repro-')))) {
  const clock = { now: Date.now() }
  const settings: Settings = {
    booksFolder: join(folder, 'Books'),
    backupsFolder: join(folder, 'Backups'),
    version: '1.0.0',
    now: () => clock.now,
  }
  const must = async (work: ReturnType<typeof openBook>) => {
    const session = await work
    if (!(session instanceof BookSession)) throw new Error(`Not opened: ${session.reason}`)
    return session
  }
  return {
    folder,
    clock,
    settings,
    create: (book: Book) => must(createBookFile(book, settings)),
    open: (path: string) => must(openBook(path, settings)),
  }
}
export const run = (session: BookSession, commands: Command[]) =>
  session.save(difference(session.book, applyCommands(session.book, commands)))
export const rename = (title: string): Command[] => [{ type: 'changeBook', values: { title } }]
export function check(holds: boolean, message: string) {
  if (holds) return
  console.error(`FAILED: ${message}`)
  process.exit(1)
}
