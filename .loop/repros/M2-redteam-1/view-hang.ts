import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { openBook } from '../../../apps/desktop/src/main/books/session.ts'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk } from './help.ts'
if (process.argv[2]) {
  console.log(JSON.stringify({ opened: 'reason' in (await openBook(process.argv[2], desk().settings)) }))
  process.exit(0)
}
const at = desk()
const made = await at.create(sampleBook())
made.close()
const raw = new DatabaseSync(made.path)
raw.exec(`DROP TABLE meta; CREATE VIEW meta AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c)
  SELECT x AS id, '' AS parent, 0 AS place, '1' AS data, 0 AS crc FROM c`)
raw.close()
const child = spawnSync(process.execPath, ['--max-old-space-size=512', import.meta.filename, made.path], { timeout: 20_000, killSignal: 'SIGKILL', encoding: 'utf8' })
check(child.status === 0, `opening the book never ended: signal ${child.signal}, status ${child.status}`)
