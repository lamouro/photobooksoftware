import { expect } from '@playwright/test'
import { applyCommands, center } from '@photobook/core'
import { applyLayout, findLayout, layouts } from '@photobook/layouts'
import { at, bookOf, photosOf, test } from './editor/desk.ts'

test('a photo dropped on a photo of another page swaps with it', async ({ desk }) => {
  const { page, photoIds } = await desk.open(({ book, photoIds: ids }) => {
    const layout = findLayout(layouts, 'two-stacked')!
    const first = applyLayout(book, book.pages[1]!.id, layout, { photoIds: ids.slice(0, 2) })
    const next = applyCommands(book, first.commands)
    const second = applyLayout(next, next.pages[4]!.id, layout, { photoIds: ids.slice(2, 4) })
    return [...first.commands, ...second.commands]
  })
  const held = async (index: number) =>
    (await bookOf(page)).pages[index]!.objects.flatMap((object) =>
      object.kind === 'photo' ? (object.photoId ?? []) : [],
    )
  const [frame] = await photosOf(page)
  const middle = center(frame!)
  const grip = await at(page, middle.x, middle.y)
  await page.mouse.click(grip.x, grip.y)
  await page.waitForTimeout(700)
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(grip.x + 20, grip.y + 20, { steps: 3 })
  const strip = page.getByRole('navigation', { name: 'Pages' })
  const thumbnail = strip.getByRole('button', { name: 'Pages 4 and 5' })
  const box = (await thumbnail.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 5 })
  await expect(strip.locator('[aria-current]')).toHaveAccessibleName('Pages 4 and 5')
  const target = (await bookOf(page)).pages[4]!.objects.find(({ kind }) => kind === 'photo')!
  const to = center(target)
  const there = await at(page, to.x, to.y)
  await page.mouse.move(there.x, there.y, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => held(4)).toContain(photoIds[0])
  expect(await held(4)).toHaveLength(2)
  expect(await held(1)).toHaveLength(2)
})
