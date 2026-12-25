import { expect } from '@playwright/test'
import { bookOf, test } from './editor/desk.ts'

test('numbers entered for one size are not used for a book of another size', async ({ desk }) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Exported page width').fill('8.125in')
  await dialog.getByLabel('Exported page height').fill('10.25in')
  await dialog.getByLabel('Exported cover width').fill('16.5in')
  await dialog.getByLabel('Exported cover height').fill('10.25in')
  await dialog.getByLabel('Spine width').fill('0.1in')
  await dialog.getByRole('button', { name: 'Save measurements' }).click()
  await page.getByRole('button', { name: 'Create book' }).click()
  await page.getByRole('application').waitFor()

  await page.evaluate(() => harness.newBook())
  await page.getByRole('radio', { name: /7 × 7/ }).check()
  await page.getByRole('radio', { name: 'Softcover' }).check()
  await page.getByRole('button', { name: 'Create book' }).click()
  await page.getByRole('application').waitFor()
  const { spec } = await bookOf(page)
  expect(spec.size).toBe('7x7')
  const { exportedPage, exportedCover } = spec.profile
  const inches = [exportedPage, exportedCover].map((size) => size && `${size.width / 72} x ${size.height / 72} in`)
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const isFlagged = await dialog.getByText(/changed since these numbers were entered/).isVisible()
  if (!isFlagged) {
    expect(inches, 'measurements used without a warning in a 7 x 7 in book').toEqual([null, null])
  }
})
