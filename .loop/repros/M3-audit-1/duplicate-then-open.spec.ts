import { randomBytes } from 'node:crypto'
import { expect } from '@playwright/test'
import { photoRecord } from '../../../packages/core/tests/sample-book.ts'
import { createBook } from '@photobook/core'
import { spec } from '../../../packages/core/tests/sample-book.ts'
import { fingerprintOf } from '../src/main/books/photo-store.ts'
import { BookSession, createBookFile } from '../src/main/books/session.ts'
import { answerDialogs, closeWindow, newWindow, test } from './app.ts'

test('a book opened while it is being duplicated stays open and saves', async ({ started }, info) => {
  test.setTimeout(120_000)
  const { app, home } = started
  const made = await createBookFile(createBook(spec, { title: 'Holiday' }), {
    booksFolder: info.outputPath('documents', 'Photo Books'),
    backupsFolder: info.outputPath('data', 'Backups'),
    version: '1.0.0',
  })
  if (!(made instanceof BookSession)) throw new Error('No book')
  const book = made.book
  const photos = Array.from({ length: 150 }, () => {
    const original = randomBytes(1_500_000)
    const print = fingerprintOf(original)
    made.photos.put(print, { original, preview: original.subarray(0, 300_000), thumbnail: original.subarray(0, 9000) })
    return photoRecord(print, { sourceKind: 'phone' })
  })
  const { applyCommands, difference } = await import('@photobook/core')
  made.save(difference(book, applyCommands(book, [{ type: 'putPhotos', photos }])))
  const { path } = made
  made.close()

  await answerDialogs(app, [path])
  const first = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await first.getByRole('application').waitFor()
  await closeWindow(app, first)
  await home.getByRole('button', { name: 'More for Holiday' }).click()
  await home.getByRole('menuitem', { name: 'Duplicate' }).click()
  await home.waitForTimeout(300)
  const page = await newWindow(app, () => home.getByRole('button', { name: /^Holiday/ }).first().click())
  await page.getByRole('application').waitFor()
  await expect(home.locator('.card-title', { hasText: 'Holiday copy' })).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press('p')
  await page.waitForTimeout(1500)
  await expect(page.locator('.save-status')).toHaveText('Saved')
  await expect(page.getByRole('button', { name: 'Save somewhere else' })).toHaveCount(0)
})
