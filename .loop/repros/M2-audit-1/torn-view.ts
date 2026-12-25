import { fork } from 'node:child_process'
import { once } from 'node:events'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { bookProblem } from '@photobook/core'
import { openBook, BookSession } from '../../../apps/desktop/src/main/books/session.ts'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk } from './help.ts'
const at = desk()
const made = await at.create(sampleBook())
made.close()
const other = fork(join(import.meta.dirname, 'writer.ts'), [made.path, join(at.folder, 'other')])
await once(other, 'message')
const wrong = []
for (let count = 0; count < 400 && !wrong.length; count += 1) {
  const view = await openBook(made.path, at.settings)
  if (!(view instanceof BookSession)) {
    if (view.reason !== 'cannotOpen') wrong.push(`${count}: ${view.reason}`)
    continue
  }
  const added = view.book.pages.length === 22 && view.book.pages[2]!.objects.length !== 2
  if (view.recovered || bookProblem(view.book) || added) {
    wrong.push(`open ${count}: recovered ${JSON.stringify(view.recovered)}, page without its objects ${added}`)
  }
  view.close()
}
other.kill('SIGKILL')
await once(other, 'exit')
check(!wrong.length, `${wrong[0]}; files: ${readdirSync(dirname(made.path)).join(', ')}`)
