import { mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, type Command, createBook, difference } from '@photobook/core'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { spec } from '../../../../../packages/core/tests/sample-book.ts'
import { BookSession, createBookFile, openBook, type Settings } from './session.ts'

vi.setConfig({ testTimeout: 30_000 })

let folder = ''
let settings: Settings
const sessions: BookSession[] = []
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'moved-'))
  settings = { booksFolder: folder, backupsFolder: join(folder, 'backups'), version: '1.0.0' }
})
afterEach(() => {
  for (const session of sessions.splice(0)) session.close()
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
})

async function make(title: string): Promise<BookSession> {
  const session = await createBookFile(createBook(spec, { title }), settings)
  if (!(session instanceof BookSession)) throw new Error('No book')
  sessions.push(session)
  return session
}
const changeOf = (session: BookSession, title: string) => {
  const command: Command = { type: 'changeBook', values: { title } }
  return difference(session.book, applyCommands(session.book, [command]))
}

test.skipIf(process.platform === 'win32')(
  'a book moved while it is open is found again and keeps saving there',
  async () => {
    const session = await make('Trip')
    const other = await make('Other')
    const { path } = session
    mkdirSync(join(folder, 'archive'))
    const moved = join(folder, 'archive', 'Trip 2024.pbook')
    renameSync(path, moved)
    const change = changeOf(session, 'After the move')
    expect(session.save(change)).toEqual({ saved: false, reason: 'moved' })

    expect(session.findAgain(change, join(folder, 'nowhere.pbook'))).toMatchObject({ saved: false })
    expect(session.findAgain(change, other.path)).toEqual({ saved: false, reason: 'moved' })
    expect(session.path).toBe(path)
    expect(session.findAgain(change, moved)).toMatchObject({ saved: true })
    expect(session.path).toBe(moved)
    expect(session.save(changeOf(session, 'And on')).saved).toBe(true)

    session.close()
    const again = await openBook(moved, settings)
    if (!(again instanceof BookSession)) throw new Error('Not opened')
    sessions.push(again)
    expect(again.book.title).toBe('And on')
    expect(again.viewing).toBeNull()
  },
)
