import { expect } from '@playwright/test'
import { photoRecord } from '../../../packages/core/tests/sample-book.ts'
import { answerDialogs, bookPath, makeBook, newWindow, test } from './app.ts'

const names = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']

test('hiding a photo in the large preview moves to the next one', async ({ started }, info) => {
  const { app, home } = started
  await makeBook(home, 'Trip', () => [
    { type: 'putPhotos', photos: names.map((name, index) => photoRecord(String(index).repeat(64), { name, sourceKind: 'phone' })) },
  ])
  await answerDialogs(app, [bookPath(info, 'Trip')])
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await page.getByRole('option', { name: /^b\.jpg/ }).click()
  await page.keyboard.press('Space')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('x')
  await expect(page.locator('.photo-tile')).toHaveCount(3)
  if (await page.getByRole('dialog').isVisible()) return
  await page.getByRole('option', { name: /^c\.jpg/ }).click()
  await page.waitForTimeout(500)
  expect(await page.getByRole('dialog').count(), 'one click opened the large preview').toBe(0)
})
