import { expect } from '@playwright/test'
import { drag, frameOn, objects, test } from './editor/desk.ts'

test('Delete pressed during a drag removes the frame and the editor stays', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) =>
    frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 220, height: 160 }),
  )
  await drag(page, [-450, 100], [-400, 200], { drop: false })
  await page.keyboard.press('Delete')
  await page.mouse.move(700, 400)
  await page.mouse.up()
  await expect(page.getByRole('application')).toBeVisible()
  expect(await objects(page)).toHaveLength(0)
})
