import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import { applyCommands, createBook, difference } from '@photobook/core'
import { photoRecord, spec } from '../../../packages/core/tests/sample-book.ts'
import { BookFile } from '../src/main/books/book-file.ts'
import { fingerprintOf } from '../src/main/books/photo-store.ts'
import { BookSession, createBookFile } from '../src/main/books/session.ts'
import { answerDialogs, bookPath, closeWindow, newWindow, test } from './app.ts'

test('a duplicate that says nothing has every photo, also when the book is closed meanwhile', async ({ started }, info) => {
  test.setTimeout(120_000)
  const { app, home } = started
  const made = await createBookFile(createBook(spec, { title: 'Holiday' }), {
    booksFolder: info.outputPath('documents', 'Photo Books'),
    backupsFolder: info.outputPath('data', 'Backups'),
    version: '1.0.0',
  })
  if (!(made instanceof BookSession)) throw new Error('No book')
  const photos = Array.from({ length: 150 }, () => {
    const original = randomBytes(1_500_000)
    const print = fingerprintOf(original)
    made.photos.put(print, { original, preview: original.subarray(0, 300_000), thumbnail: original.subarray(0, 9000) })
    return photoRecord(print, { sourceKind: 'phone' })
  })
  made.save(difference(made.book, applyCommands(made.book, [{ type: 'putPhotos', photos }])))
  const { path } = made
  made.close()

  await answerDialogs(app, [path])
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await page.getByRole('application').waitFor()
  await home.getByRole('button', { name: 'More for Holiday' }).click()
  await home.getByRole('menuitem', { name: 'Duplicate' }).click()
  await home.waitForTimeout(300)
  await closeWindow(app, page)
  const copy = home.locator('.card-title', { hasText: 'Holiday copy' })
  const refused = home.getByRole('dialog')
  await expect(copy.or(refused).first()).toBeVisible({ timeout: 60_000 })
  if (await refused.isVisible()) return
  const target = bookPath(info, 'Holiday copy')
  expect(existsSync(target)).toBe(true)
  const file = BookFile.open(target, true)
  const kept = photos.filter(({ fingerprint }) => file.photos.has(fingerprint, 'original')).length
  file.close()
  expect(kept, 'photos in the copy').toBe(photos.length)
})
