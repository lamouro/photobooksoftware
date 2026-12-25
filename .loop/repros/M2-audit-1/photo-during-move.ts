import { join } from 'node:path'
import { createBook, difference } from '@photobook/core'
import { fingerprintOf } from '../../../apps/desktop/src/main/books/photo-store.ts'
import { photoRecord, spec } from '../../../packages/core/tests/sample-book.ts'
import { check, desk, run } from './help.ts'
const at = desk()
const session = await at.create(createBook(spec))
const add = (name: string) => {
  const original = Buffer.alloc(500_000, name)
  const photo = photoRecord(fingerprintOf(original), { name, sourceKind: 'google' })
  session.photos.put(photo.fingerprint, { original })
  return photo
}
run(session, [{ type: 'putPhotos', photos: [add('one'), add('two'), add('three')] }])
const moving = session.saveElsewhere(difference(session.book, session.book), join(at.folder, 'New.pbook'))
let late
try {
  late = add('late')
} catch {
  process.exit(0)
}
check((await moving).saved, 'moved')
check(run(session, [{ type: 'putPhotos', photos: [late] }]).saved, 'record saved')
check(session.photos.has(late.fingerprint, 'original'), 'the photo stored during Save elsewhere is not in the book')
session.close()
