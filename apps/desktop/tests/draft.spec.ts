import { expect } from '@playwright/test'
import { photosOn } from '@photobook/core'
import { BookFile } from '../src/main/books/book-file.ts'
import type { Book } from '@photobook/core'
import { answerDialogs, bookPath, capture, makeInWindow, newWindow, shoot, test } from './app.ts'
import { shootHoliday } from './holiday.ts'

const readBook = (path: string): Book => {
  const file = BookFile.open(path, true)
  const book = file.read().book as Book
  file.close()
  return book
}

test('a book is drafted from 40 photos, tried again and taken back', async ({ started }, info) => {
  const { app, home } = started
  const paths = await shootHoliday(info.outputPath('camera'), 40)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /Sort my photos into pages/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await expect(dialog.getByText('Add photos to get started')).toBeVisible()
  await capture(page, 'draft-1-empty')
  await answerDialogs(app, paths)
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  const start = dialog.getByRole('button', { name: 'Sort into pages' })
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await dialog.getByRole('radio', { name: 'Orchard' }).check()
  await page.waitForTimeout(500)
  const plan = dialog.getByText(/^\d+ photos, 3 chapters, about \d+ pages$/)
  const [photos = '', , pages = ''] = ((await plan.textContent()) ?? '').match(/\d+/g) ?? []
  expect(Number(photos)).toBeGreaterThan(35)
  await capture(page, 'draft-2-choices')
  await start.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(`Sorted ${photos} photos into ${pages} pages.`)).toBeVisible({
    timeout: 30_000,
  })
  await expect(page).toHaveTitle('Our summer – Saved')
  await page.waitForTimeout(500)
  await capture(page, 'draft-3-drafted')
  const drafted = readBook(bookPath(info, 'Our summer'))
  expect(photosOn(drafted).size).toBe(Number(photos))
  expect(drafted.theme?.name).toBe('Orchard')
  for (let turn = 0; turn < 3; turn += 1) {
    await page.getByRole('button', { name: 'Next pages' }).click()
  }
  await page.waitForTimeout(500)
  await capture(page, 'draft-4-inside')

  await page.getByRole('button', { name: 'Try another', exact: true }).click()
  await expect(page.getByText('Version 2')).toBeVisible()
  await expect(page).toHaveTitle('Our summer – Saved')
  expect(readBook(bookPath(info, 'Our summer')).pages).not.toEqual(drafted.pages)
  await page.getByRole('button', { name: 'Previous version' }).click()
  await expect(page.getByText('Version 1')).toBeVisible()
  await expect(page).toHaveTitle('Our summer – Saved')
  expect(readBook(bookPath(info, 'Our summer')).pages).toEqual(drafted.pages)

  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await expect(dialog.getByRole('radio', { name: /A new book/ })).toBeChecked()
  await page.waitForTimeout(1000)
  await capture(page, 'draft-5-again')
  const copy = await newWindow(app, () =>
    dialog.getByRole('button', { name: 'Sort into pages' }).click(),
  )
  await expect(copy).toHaveTitle('Our summer – Saved')
  expect(photosOn(readBook(bookPath(info, 'Our summer (sorted)'))).size).toBe(Number(photos))
  await expect(copy.getByText(`Sorted ${photos} photos into ${pages} pages.`)).toBeVisible()
  await copy.getByRole('button', { name: 'See which' }).click()
  const leftOut = copy.getByRole('dialog', { name: 'Left out' }).getByRole('listitem')
  await expect(leftOut).toHaveCount(40 - Number(photos))
  await capture(copy, 'draft-6-left-out')

  await page.keyboard.press('Control+z')
  await expect(page).toHaveTitle('Our summer – Saved')
  const undone = readBook(bookPath(info, 'Our summer'))
  expect(photosOn(undone).size).toBe(0)
  expect(undone.theme).toBeNull()
})

test('a change made after undoing Auto-sort is not offered another version', async ({
  started,
}, info) => {
  const page = await makeInWindow(started, 'Our summer')
  await page.getByRole('button', { name: 'End the tour' }).click()
  await answerDialogs(started.app, await shoot(info.outputPath('camera'), 8))
  await page.getByRole('button', { name: 'Add photos', exact: true }).last().click()
  await page.getByRole('button', { name: 'Sort into pages' }).click()
  const start = page.getByRole('dialog').getByRole('button', { name: 'Sort into pages' })
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await start.click()
  const sorted = page.getByText(/^Sorted \d+ photos/)
  const another = page.getByRole('button', { name: 'Try another', exact: true })
  await expect(sorted).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press('Control+z')
  await expect(sorted).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(another).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(sorted).toHaveCount(0)

  await page.getByRole('option').first().click()
  const used = page.getByTitle('Used 1 time. Show the page')
  await expect(used).toHaveCount(1)
  await expect(page).toHaveTitle('Our summer – Saved')
  await expect(sorted).toHaveCount(0)
  await expect(another).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(used).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(used).toHaveCount(1)
})
