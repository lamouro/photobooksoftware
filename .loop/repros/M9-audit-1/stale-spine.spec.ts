import { expect } from '@playwright/test'
import { test } from './editor/desk.ts'

test('numbers entered for other paper stay out of date until new ones are typed', async ({ desk }) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Exported cover width').fill('16.5in')
  await dialog.getByLabel('Exported cover height').fill('10.25in')
  await dialog.getByLabel('Spine width').fill('0.1in')
  await dialog.getByRole('button', { name: 'Save measurements' }).click()
  await page.getByRole('radio', { name: 'Premium' }).check()
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const old = dialog.getByText('The page count or paper has changed since these numbers were entered.')
  await expect(old).toBeVisible()
  await dialog.getByRole('switch', { name: 'Print crop marks' }).click()
  await dialog.getByRole('button', { name: 'Save measurements' }).click()
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  await expect(old).toBeVisible()
})
