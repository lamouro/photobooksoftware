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

test('the themes stay in view when More choices is open', async ({ started }, info) => {
  const page = await withPhotos(started, info)
  await page.getByRole('button', { name: 'Pages 2 and 3', exact: true }).click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  const themes = dialog.locator('.draft-themes')
  const height = () => themes.evaluate((element) => element.clientHeight)
  expect(await height()).toBeGreaterThan(60)
  await dialog.getByText('More choices').click()
  await page.waitForTimeout(500)
  expect(await height()).toBeGreaterThan(60)
})
