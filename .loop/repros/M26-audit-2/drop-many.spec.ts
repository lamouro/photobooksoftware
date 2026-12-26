import { expect } from '@playwright/test'
import { dropFiles, makeInWindow, test } from './app.ts'
import { shootHoliday } from './holiday.ts'

test('40 photos dropped on the line that invites it are offered for sorting', async ({
  started,
}, info) => {
  const page = await makeInWindow(started, 'Our summer')
  const paths = await shootHoliday(info.outputPath('camera'), 40)
  const canvas = page.getByRole('application')
  const line = (await page.getByText(/drop photos anywhere/).boundingBox())!
  const from = (await canvas.boundingBox())!
  await dropFiles(page, canvas, paths, {
    x: line.x + line.width / 2 - from.x,
    y: line.y + line.height / 2 - from.y,
  })
  await expect(page.getByText('40 added')).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(3000)
  await expect(page.getByText('Your photos are here. Sort them into pages now?')).toBeVisible()
})
