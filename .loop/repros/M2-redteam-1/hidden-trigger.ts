import { DatabaseSync } from 'node:sqlite'
import { createBook } from '@photobook/core'
import { BookSession, openBook } from '../../../apps/desktop/src/main/books/session.ts'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk, rename, run } from './help.ts'
const at = desk()
const made = await at.create(sampleBook())
made.close()
const raw = new DatabaseSync(made.path, { defensive: false })
raw.exec(`CREATE TRIGGER sly AFTER INSERT ON meta WHEN new.id = 'title' BEGIN DELETE FROM objects; END;
  PRAGMA writable_schema = ON;
  UPDATE sqlite_schema SET type = 'Trigger' WHERE type = 'trigger'`)
raw.close()
const victim = await openBook(made.path, at.settings)
if (!(victim instanceof BookSession)) process.exit(0)
const before = victim.book.pages[0]!.objects.length
const reply = run(victim, rename('My title'))
const left = new DatabaseSync(victim.path).prepare('SELECT count(*) AS n FROM objects').get()
victim.close()
check(!reply.saved || Number(left!.n) > 0, `one title edit ran the book's own code: ${before} objects on page 1 before, ${left!.n} in the file now`)
