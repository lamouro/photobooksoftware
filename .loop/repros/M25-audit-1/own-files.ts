import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBook, includedProfiles, makeSpec, type Book } from '@photobook/core'
import { exportPrint } from '../../../packages/export/src/index.ts'
import { checkPdf } from '../../../packages/export/src/check-pdf.ts'
import { requestFor } from '../../../packages/export/tests/books.ts'

export async function findingsForOwn(book: Book, part: 'pages' | 'cover') {
  const folder = mkdtempSync(join(tmpdir(), 'own-'))
  try {
    const made = await exportPrint(requestFor(book, folder))
    if (made.kind !== 'done') throw new Error(JSON.stringify(made))
    return checkPdf({ path: made.paths[part === 'pages' ? 0 : 1]!, spec: book.spec, part }).findings
  } finally {
    rmSync(folder, { recursive: true })
  }
}
export const magazine = (pages = 24) =>
  createBook(makeSpec({ size: 'magazine', cover: 'softcover', paper: 'standard', profile: {
    ...includedProfiles[0]!, exportedPage: { width: 621, height: 810 }, exportedCover: { width: 1260, height: 810 }, spineWidth: 18, enteredFor: { pages, paper: 'standard' },
  } }))
export const spreads = () =>
  createBook(makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: {
    ...includedProfiles[1]!, bleed: { top: 9, bottom: 9, outside: 9, inside: 0 }, spreads: true } }))
