import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyCommands, createBook, difference } from '../../../packages/core/src/index.ts'
import { photoFrame, photoRecord, spec } from '../../../packages/core/tests/sample-book.ts'

const asked: string[] = []
const { readFile, stat, open } = fs.promises
const watch =
  <A extends unknown[], R>(real: (...values: A) => R) =>
  (...values: A): R => {
    if (String(values[0]).startsWith('\\\\')) asked.push(String(values[0]))
    return real(...values)
  }
Object.assign(fs.promises, { readFile: watch(readFile as never), stat: watch(stat as never), open: watch(open as never) })
syncBuiltinESMExports()
const { BookSession, createBookFile, openBook } = await import('../../../apps/desktop/src/main/books/session.ts')

const folder = fs.mkdtempSync(join(tmpdir(), 'pb-server-'))
const settings = { booksFolder: join(folder, 'Books'), backupsFolder: join(folder, 'Backups'), version: '1.0.0' }
const made = await createBookFile(createBook(spec, { title: 'From a stranger' }), settings)
if (!(made instanceof BookSession)) throw new Error('No book')
const photo = photoRecord('0'.repeat(64), { sourcePath: '\\\\server.example\\share\\beach.jpg' })
made.save(
  difference(
    made.book,
    applyCommands(made.book, [
      { type: 'putPhotos', photos: [photo] },
      { type: 'addObjects', pageId: made.book.pages[1]!.id, objects: [photoFrame(photo.id)] },
    ]),
  ),
)
await made.storeOriginals()
made.close()
asked.length = 0
const opened = await openBook(made.path, settings)
if (!(opened instanceof BookSession)) throw new Error('Not opened')
await opened.storeOriginals()
opened.close()
fs.rmSync(folder, { recursive: true, force: true })
console.log(`Opening the book asked for ${asked.length} files on another computer: ${[...new Set(asked)].join(', ')}`)
process.exitCode = asked.length ? 1 : 0
