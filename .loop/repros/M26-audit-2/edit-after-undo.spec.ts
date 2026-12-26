import { expect } from '@playwright/test'
import { answerDialogs, makeInWindow, test } from './app.ts'
import { shootHoliday } from './holiday.ts'

test('a change made after undoing Auto-sort can always be brought back', async ({
  started,
}, info) => {
  const page = await makeInWindow(started, 'Our summer')
  await answerDialogs(started.app, await shootHoliday(info.outputPath('camera'), 16))
  await page.getByRole('button', { name: 'Add photos' }).first().click()
  await expect(page.getByText('16 added')).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  const sort = dialog.getByRole('button', { name: 'Sort into pages' })
  await expect(sort).toBeEnabled({ timeout: 60_000 })
  await sort.click()
  const sorted = page.getByText(/^Sorted \d+ photos/)
  await expect(sorted).toBeVisible({ timeout: 60_000 })
  const undo = page.getByRole('button', { name: /^Undo/ })
  await undo.click()
  await expect(sorted).toHaveCount(0)
  await page.getByRole('option').first().click()
  const used = page.getByTitle('Used 1 time. Show the page')
  await expect(used).toHaveCount(1)
  await page.waitForTimeout(500)
  const again = page.getByRole('button', { name: 'Try another', exact: true })
  if (await again.count()) {
    await again.click()
    await expect(page.getByText('Version 2')).toBeVisible({ timeout: 60_000 })
    await undo.click()
    await page.waitForTimeout(1000)
  }
  await expect(used).toHaveCount(1)
})
