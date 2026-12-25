import { expect } from '@playwright/test'
import { answerDialogs, newWindow, test } from './app.ts'
import { shootHoliday } from './holiday.ts'

test('a draft into a new book lists the photos it left out', async ({ started }, info) => {
  const { app, home } = started
  const paths = await shootHoliday(info.outputPath('camera'), 12)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /Draft it from my photos/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  const dialog = page.getByRole('dialog', { name: 'Draft my book' })
  await answerDialogs(app, paths)
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  const start = dialog.getByRole('button', { name: 'Draft my book' })
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await dialog.getByRole('switch', { name: 'Skip blurry photos and duplicates' }).uncheck()
  await start.click()
  await expect(page.getByText(/^Drafted \d+ pages/)).toBeVisible()
  await page.getByRole('listbox').getByRole('option').first().click()
  await page.keyboard.press('x')
  await page.getByRole('button', { name: 'Draft', exact: true }).click()
  await dialog.getByLabel('Photos', { exact: true }).selectOption('All photos')
  await expect(dialog.getByRole('radio', { name: /A new book/ })).toBeChecked()
  await expect(dialog.getByText(/1 photo left out: hidden/)).toBeVisible()
  const copy = await newWindow(app, () => start.click())
  await expect(copy.getByRole('application')).toBeVisible()
  await copy.waitForTimeout(2000)
  const lists = await Promise.all(
    [page, copy].map((each) => each.getByRole('button', { name: 'See which' }).count()),
  )
  expect(Math.max(...lists), 'a list of the photos left out').toBeGreaterThan(0)
})
