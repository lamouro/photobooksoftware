import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { crc32 } from 'node:zlib'
import { applyCommands, difference } from '@photobook/core'
import { BookSession, openBook } from '../../../apps/desktop/src/main/books/session.ts'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk, rename } from './help.ts'
const at = desk()
const made = await at.create(sampleBook())
made.close()
const raw = new DatabaseSync(made.path)
const data = '"some day"'
raw.exec('DELETE FROM backups')
raw.prepare("UPDATE meta SET data = ?, crc = ? WHERE id = 'changedAt'").run(data, crc32(JSON.stringify(['changedAt', '', 0, data])))
raw.close()
const session = await openBook(made.path, { ...at.settings, backupsFolder: join(at.folder, 'None') })
if (!(session instanceof BookSession)) process.exit(0)
const change = difference(session.book, applyCommands(session.book, rename('My work')))
const tried = async (work: () => unknown) => {
  try {
    return JSON.stringify(await work())
  } catch (error) {
    return String(error)
  }
}
const saved = await tried(() => session.save(change))
const moved = await tried(() => session.saveElsewhere(change, join(at.folder, 'Else.pbook')))
check(/"saved":true/.test(saved + moved), `the book opened for editing (${session.viewing}), but save: ${saved}; save elsewhere: ${moved}; backups: ${session.backups().length}`)
