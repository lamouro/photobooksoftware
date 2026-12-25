import { expect } from '@playwright/test'
import { at, click, frameOn, objects, test } from './editor/desk.ts'

test('exact position does not move a locked object', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) => [
    ...frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 150, height: 100, locked: true }),
    ...frameOn(book, photoIds[1]!, { x: 60, y: 300, width: 150, height: 100 }),
  ])
  await page.getByRole('switch', { name: 'Precise' }).click()
  await click(page, -500, 80)
  const point = await at(page, -500, 320)
  await page.keyboard.down('Shift')
  await page.mouse.click(point.x, point.y)
  await page.keyboard.up('Shift')
  await page.getByLabel('X', { exact: true }).fill('2in')
  await page.keyboard.press('Enter')
  const all = await objects(page)
  expect(all.find(({ locked }) => !locked)!.x).not.toBeCloseTo(60 - 576)
  expect(all.find(({ locked }) => locked)!.x).toBeCloseTo(60 - 576)
})
