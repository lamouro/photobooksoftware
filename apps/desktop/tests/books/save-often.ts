import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { applyCommands, blankPage, type Command, difference } from '@photobook/core'
import { photoFrame } from '../../../../packages/core/tests/sample-book.ts'
import { BookSession, openBook } from '../../src/main/books/session.ts'

const [, , path = ''] = process.argv
const folder = join(path, '..')
const session = await openBook(path, {
  booksFolder: folder,
  backupsFolder: join(folder, 'Held'),
  version: '1.0.0',
})
if (!(session instanceof BookSession)) throw new Error(session.reason)
const save = async (command: Command) => {
  session.save(difference(session.book, applyCommands(session.book, [command])))
  await setTimeout(5)
}
process.send?.('open')
for (;;) {
  const pages = [blankPage(), blankPage()].map((page) => ({ ...page, objects: [photoFrame(null)] }))
  await save({ type: 'addPages', at: 2, pages })
  await save({ type: 'deletePages', pageIds: pages.map(({ id }) => id) })
}
