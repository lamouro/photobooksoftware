import { type Change, isChange } from '@photobook/core'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk, rename, run } from './help.ts'
const at = desk()
const session = await at.create(sampleBook())
run(session, rename('Newest work'))
const change: Change = {
  values: {}, styles: {}, stories: {}, photos: {}, pageIds: null,
  pages: { [session.book.cover.id]: null },
}
if (!isChange(change)) process.exit(0)
try {
  if (!session.save(change).saved) process.exit(0)
} catch {
  process.exit(0)
}
session.close()
const again = await at.open(session.path)
const said = `recovered ${JSON.stringify(again.recovered)}, title "${again.book.title}"`
again.close()
check(!again.recovered, `the save was answered with "saved", then the file reads as damaged: ${said}`)
