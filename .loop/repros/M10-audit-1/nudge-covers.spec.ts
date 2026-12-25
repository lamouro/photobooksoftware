import { expect } from '@playwright/test'
import { bookOf, click, frameOn, test } from './editor/desk.ts'

test('nudging a photo that fills the spread leaves it behind the photos on the pages', async ({ desk }) => {
  const { page, photoIds } = await desk.open(({ book, photoIds: ids }) => [
    ...frameOn(book, ids[0]!, { x: 60, y: 60, width: 220, height: 160 }),
    ...frameOn(book, ids[1]!, { x: 300, y: 300, width: 150, height: 150 }, 2),
  ])
  await click(page, -500, 80)
  await page.getByRole('button', { name: 'Fill spread' }).click()
  await page.getByRole('button', { name: 'Undo' }).focus()
  await page.locator('.for-readers button').first().focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(200)
  const { pages } = await bookOf(page)
  const order = pages[2]!.objects.map((object) => (object.kind === 'photo' ? object.photoId : null))
  expect(order.at(-1), 'the photo in front on the right page').toBe(photoIds[1])
  expect([...pages[1]!.objects, ...pages[2]!.objects]).toHaveLength(2)
})
