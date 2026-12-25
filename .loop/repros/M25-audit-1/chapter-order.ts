import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportEbook } from '../../../packages/export/src/index.ts'
import { bookWith, requestFor } from '../../../packages/export/tests/books.ts'
import { filesInZip } from '../../../packages/export/tests/zip.ts'

const folder = mkdtempSync(join(tmpdir(), 'ebook-'))
try {
  const book = {
    ...bookWith([[], [], []]),
    id: randomUUID(),
    chapters: [
      { id: 'b', name: 'Second', startPageId: 'page2' },
      { id: 'a', name: 'First', startPageId: 'page1' },
    ],
  }
  const made = await exportEbook(requestFor(book, folder))
  if (made.kind !== 'done') throw new Error(made.kind)
  const contents = (await filesInZip(made.paths[0]!)).get('book/contents.xhtml')!.toString('utf8')
  const links = Array.from(contents.matchAll(/href="(page-\d+)/g), ([, name]) => name)
  assert.deepEqual(links, links.toSorted())
} finally {
  rmSync(folder, { recursive: true })
}
