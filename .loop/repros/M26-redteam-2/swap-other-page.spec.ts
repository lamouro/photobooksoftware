import { expect, type Page } from '@playwright/test'
import { applyCommands, type Box, center, type Id, type PhotoFrame } from '@photobook/core'
import { applyLayout, findLayout, layouts } from '@photobook/layouts'
import { at, bookOf, type Desk, photosOf, test } from './editor/desk.ts'

const thumbnail = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name })

async function inside(page: Page, name: string, side: 'left' | 'right') {
  const box = (await thumbnail(page, name).boundingBox())!
  return { x: box.x + box.width * (side === 'left' ? 0.25 : 0.75), y: box.y + box.height / 2 }
}

const heldOn = async (page: Page, index: number): Promise<Id[]> =>
  (await bookOf(page)).pages[index]!.objects.flatMap((object) =>
    object.kind === 'photo' ? (object.photoId ?? []) : [],
  )

const twoOnEach = ({ book, photoIds }: Desk) => {
  const layout =
    findLayout(layouts, 'two-stacked') ?? layouts.find(({ id }) => id.startsWith('two'))!
  const first = applyLayout(book, book.pages[1]!.id, layout, { photoIds: photoIds.slice(0, 2) })
  const next = applyCommands(book, first.commands)
  const second = applyLayout(next, next.pages[4]!.id, layout, { photoIds: photoIds.slice(2, 4) })
  return [...first.commands, ...second.commands]
}

async function carryTo(page: Page, name: string, side: 'left' | 'right') {
  const to = await inside(page, name, side)
  await page.mouse.move(to.x, to.y, { steps: 5 })
}

test('a photo dropped on a photo of another page changes places with it', async ({ desk }) => {
  const { page } = await desk.open(twoOnEach)
  const [frame] = await photosOf(page)
  const middle = center(frame!)
  const from = await at(page, middle.x, middle.y)
  await page.mouse.click(from.x, from.y)
  await page.mouse.move(from.x, from.y)
  await page.waitForTimeout(600)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y + 20, { steps: 3 })
  await carryTo(page, 'Pages 4 and 5', 'right')
  const current = page.getByRole('navigation', { name: 'Pages' }).locator('[aria-current]')
  await expect(current).toHaveAccessibleName('Pages 4 and 5')
  const [other] = (await bookOf(page)).pages[4]!.objects
  const over = await at(page, center(other as Box).x, center(other as Box).y)
  await page.mouse.move(over.x, over.y, { steps: 5 })
  await page.mouse.up()
  const other4 = (other as PhotoFrame).photoId
  await expect.poll(() => heldOn(page, 4)).toContain(frame!.photoId)
  console.log('left page holds', (await heldOn(page, 1)).length, 'right', (await heldOn(page, 4)).length)
  expect(await heldOn(page, 4), 'the page dropped on keeps its two photos').toHaveLength(2)
  expect(await heldOn(page, 1), 'the photo dropped on came back').toContain(other4)
})
