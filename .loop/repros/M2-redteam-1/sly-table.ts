import { DatabaseSync } from 'node:sqlite'
import { BookSession, openBook } from '../../../apps/desktop/src/main/books/session.ts'
import { fingerprintOf } from '../../../apps/desktop/src/main/books/photo-store.ts'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk } from './help.ts'
const at = desk()
const made = await at.create(sampleBook())
made.close()
const raw = new DatabaseSync(made.path)
raw.exec(`DROP TABLE photo_data; CREATE TABLE photo_data (fingerprint TEXT, kind TEXT, part INTEGER, bytes BLOB, UNIQUE (kind) ON CONFLICT IGNORE)`)
raw.exec("INSERT INTO photo_data VALUES ('x', 'original', 0, x'00')")
raw.close()
const session = await openBook(made.path, at.settings)
if (!(session instanceof BookSession)) process.exit(0)
const original = Buffer.alloc(100_000, 'mine')
const fingerprint = fingerprintOf(original)
try {
  session.photos.put(fingerprint, { original })
} catch {
  process.exit(0)
}
check(session.photos.has(fingerprint, 'original'), 'the photo was accepted without an error and is not in the book')
