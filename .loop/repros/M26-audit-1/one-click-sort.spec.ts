import { expect } from '@playwright/test'
import { answerDialogs, makeInWindow, type Started, test } from './app.ts'
import { shootHoliday } from './holiday.ts'
import type { TestInfo } from '@playwright/test'

async function withPhotos(started: Started, info: TestInfo) {
  const page = await makeInWindow(started, 'Our summer')
  await answerDialogs(started.app, await shootHoliday(info.outputPath('camera'), 16))
  await page.getByRole('button', { name: 'Add photos' }).first().click()
  await expect(page.getByText('16 added')).toBeVisible({ timeout: 60_000 })
  return page
}

test('clicking a photo onto the page does not narrow Auto-sort to that photo', async ({
  started,
}, info) => {
  const page = await withPhotos(started, info)
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await expect(dialog.getByRole('button', { name: 'Sort into pages' })).toBeEnabled({
    timeout: 60_000,
  })
  await expect(dialog.getByText(/^16 photos/)).toBeVisible()
})
