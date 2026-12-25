import { join } from 'node:path'
import { openBook } from '../../src/main/books/session.ts'

const [, , path = ''] = process.argv
const folder = join(path, '..')
await openBook(path, { booksFolder: folder, backupsFolder: join(folder, 'Held'), version: '1.0.0' })
process.send?.('open')
setInterval(() => {}, 1000)
