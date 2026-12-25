import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createBook } from '@photobook/core'
import { fingerprintOf } from '../../../apps/desktop/src/main/books/photo-store.ts'
import { pageId, photoFrame, photoRecord, spec } from '../../../packages/core/tests/sample-book.ts'
import { check, desk, run } from './help.ts'
const at = desk()
let session = await at.create(createBook(spec))
const original = Buffer.alloc(300_000, 'beach')
const sourcePath = join(at.folder, 'beach.jpg')
writeFileSync(sourcePath, original)
const photo = photoRecord(fingerprintOf(original), { sourcePath })
session.photos.put(photo.fingerprint, { original })
run(session, [
  { type: 'putPhotos', photos: [photo] },
  { type: 'addObjects', pageId: pageId(session.book, 3), objects: [photoFrame(photo.id)] },
])
session.close()
const raw = new DatabaseSync(session.path)
raw.exec("UPDATE photo_data SET bytes = zeroblob(length(bytes)) WHERE kind = 'original'")
raw.close()
session = await at.open(session.path)
await session.tidying
check(session.photos.read(photo.fingerprint, 'original') === undefined || !!session.lostPhotos, 'set up')
const said = await session.storeOriginal(photo.id)
session.photos.put(photo.fingerprint, { original })
check(
  session.photos.read(photo.fingerprint, 'original') !== undefined,
  `storeOriginal said ${said}, missing list ${session.originalsMissing().length}, but the original is still unreadable`,
)
session.close()
