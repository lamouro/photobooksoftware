import { expect } from '@playwright/test'
import { photoRecord } from '../../../packages/core/tests/sample-book.ts'
import { answerDialogs, bookPath, makeBook, newWindow, test } from './app.ts'

const names = ['beach-1.jpg', 'city-1.jpg', 'city-2.jpg', 'city-3.jpg']

test('only the photos shown as selected are dragged into an album', async ({ started }, info) => {
  const { app, home } = started
  await makeBook(home, 'Trip', () => [
    { type: 'putPhotos', photos: names.map((name, index) => photoRecord(String(index).repeat(64), { name, sourceKind: 'phone' })) },
    { type: 'changeBook', values: { albums: [{ id: 'sea', name: 'Sea', photoIds: [] }] } },
  ])
  await answerDialogs(app, [bookPath(info, 'Trip')])
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await page.getByRole('option', { name: /beach-1/ }).click()
  await page.keyboard.press('Control+a')
  await expect(page.getByText('4 selected')).toBeVisible()
  await page.getByLabel('Search photos').fill('beach')
  await expect(page.getByText('1 selected')).toBeVisible()
  await expect(page.locator('.photo-tile')).toHaveCount(1)
  await page.getByRole('option', { name: /beach-1/ }).dragTo(page.getByRole('button', { name: /^Sea/ }))
  await expect(page.getByRole('button', { name: /^Sea/ })).toHaveText(/Sea\s*1$/)
})
