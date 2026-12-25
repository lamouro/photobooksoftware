import { expect } from '@playwright/test'
import { makeInWindow, test } from './app.ts'

test('Auto-sort offers Google Photos beside Add photos', async ({ started }) => {
  const page = await makeInWindow(started, 'Our summer')
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await expect(dialog.getByRole('button', { name: 'Add photos' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /Google Photos/ })).toBeVisible()
})
