import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { answerDialogs, bookPath, capture, dropFiles, makeInWindow, shoot, test } from './app.ts'

for (const scale of [1, 2]) {
  test.describe(`at ${scale * 100}%`, () => {
    test.use({ scale })

    test('a partly failed import and a book that was moved each say what to do', async ({
      started,
    }, info) => {
      const { app } = started
      const book = await makeInWindow(started, 'Trip')
      await expect(book).toHaveTitle('Trip – Saved')
      const photos = await shoot(info.outputPath('camera'), 3)
      const damaged = info.outputPath('camera', 'Damaged.jpg')
      writeFileSync(damaged, 'not a photo')
      await dropFiles(book, book.getByRole('complementary', { name: 'Photos and layouts' }), [
        ...photos,
        damaged,
      ])
      await expect(book.getByText('1 photo couldn’t be read. The other 3 are ready.')).toBeVisible()
      await capture(book, 'state-partly-failed')
      await book.getByRole('button', { name: 'See which' }).click()
      await expect(book.getByRole('dialog')).toContainText('Damaged.jpg')
      await capture(book, 'state-which-failed')
      await book.keyboard.press('Escape')
      await expect(book).toHaveTitle('Trip – Saved')

      if (process.platform === 'win32') return
      const path = bookPath(info, 'Trip')
      const folder = info.outputPath('archive')
      mkdirSync(folder)
      const moved = join(folder, 'Trip.pbook')
      renameSync(path, moved)
      await book.getByRole('option', { name: 'IMG_1.jpg' }).click()
      await book.getByRole('button', { name: 'Place on this page' }).click()
      await expect(
        book.getByText('This book’s file was moved. Your work is safe in memory.'),
      ).toBeVisible()
      await expect(book.getByRole('button', { name: 'Save a new copy' })).toBeVisible()
      await capture(book, 'state-moved')
      await answerDialogs(app, [moved])
      await book.getByRole('button', { name: 'Find it' }).click()
      await expect(book).toHaveTitle('Trip – Saved')
      await expect(book.getByText('This book’s file was moved.')).toHaveCount(0)
      expect(existsSync(path)).toBe(false)
    })
  })
}
