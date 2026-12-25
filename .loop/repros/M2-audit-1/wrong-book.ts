import { rmSync, writeFileSync } from 'node:fs'
import { createBook } from '@photobook/core'
import { spec } from '../../../packages/core/tests/sample-book.ts'
import { check, desk } from './help.ts'
for (let round = 0; round < 25; round += 1) {
  const at = desk()
  const old = await at.create(createBook(spec, { title: 'Trip', author: 'Deleted book' }))
  old.close()
  rmSync(old.path)
  const now = await at.create(createBook(spec, { title: 'Trip', author: 'Current book' }))
  now.close()
  writeFileSync(now.path, 'rubbish'.repeat(1000))
  const recovered = await at.open(now.path)
  recovered.close()
  check(recovered.book.author === 'Current book', `round ${round}: recovered the ${recovered.book.author}`)
}
