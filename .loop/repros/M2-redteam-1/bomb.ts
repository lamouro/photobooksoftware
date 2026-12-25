import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { gzipSync } from 'node:zlib'
import { openBook } from '../../../apps/desktop/src/main/books/session.ts'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk } from './help.ts'
if (process.argv[2]) {
  await openBook(process.argv[2], desk().settings)
  process.exit(0)
}
const at = desk()
const made = await at.create(sampleBook())
made.close()
const raw = new DatabaseSync(made.path)
const bomb = gzipSync(`{"format":1,"book":[${'[],'.repeat(150_000_000)}0]}`)
raw.prepare('UPDATE backups SET data = ?').run(bomb)
raw.exec("UPDATE meta SET crc = 0 WHERE id = 'title'")
raw.close()
const child = spawnSync(process.execPath, ['--max-old-space-size=1500', import.meta.filename, made.path], { timeout: 300_000, encoding: 'utf8' })
check(child.status === 0, `with 1.5 GB of memory allowed, a ${Math.round(statSync(made.path).size / 1000)} KB book ended the app: signal ${child.signal}, status ${child.status}, ${/FATAL ERROR.*/.exec(child.stderr)?.[0]}`)
