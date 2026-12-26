import { expect, type Page } from '@playwright/test'
import { applyCommands, center, type Id } from '@photobook/core'
import { applyLayout, findLayout, layouts } from '@photobook/layouts'
import { photoRecord } from '../../../packages/core/tests/sample-book.ts'
import { answerDialogs, bookPath, capture, makeBook, newWindow, start, test as app } from './app.ts'
import { at, bookOf, type Desk, frameOn, photosOf, test } from './editor/desk.ts'

const movedStep = 'Move photo to another page'
const lockedNotice = 'These pages are locked.'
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

const steps = (page: Page) => page.evaluate(() => harness.steps())

const twoOnEach = ({ book, photoIds }: Desk) => {
  const layout =
    findLayout(layouts, 'two-stacked') ?? layouts.find(({ id }) => id.startsWith('two'))!
  const first = applyLayout(book, book.pages[1]!.id, layout, { photoIds: photoIds.slice(0, 2) })
  const next = applyCommands(book, first.commands)
  const second = applyLayout(next, next.pages[4]!.id, layout, { photoIds: photoIds.slice(2, 4) })
  return [...first.commands, ...second.commands]
}

async function pickUp(page: Page, below = 0.25) {
  const [frame] = await photosOf(page)
  const middle = center(frame!)
  const from = await at(page, middle.x, middle.y + frame!.height * below)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y + 20, { steps: 3 })
  return frame!.photoId!
}

async function carryTo(page: Page, name: string, side: 'left' | 'right') {
  const to = await inside(page, name, side)
  await page.mouse.move(to.x, to.y, { steps: 5 })
}

test('a photo dragged from the page onto a thumbnail moves there in one step', async ({ desk }) => {
  const { page, photoIds } = await desk.open(twoOnEach)
  const before = await bookOf(page)
  const photoId = await pickUp(page)
  await carryTo(page, 'Pages 4 and 5', 'right')
  await expect(thumbnail(page, 'Pages 4 and 5')).toHaveAttribute('data-aimed', 'right')
  await capture(page, 'move-photo-aimed')
  await carryTo(page, 'Pages 4 and 5', 'left')
  await expect(thumbnail(page, 'Pages 4 and 5')).toHaveAttribute('data-aimed', 'left')
  await carryTo(page, 'Pages 4 and 5', 'right')
  await page.mouse.up()
  await expect.poll(() => heldOn(page, 4)).toHaveLength(3)
  expect(await heldOn(page, 4)).toContain(photoId)
  expect(await heldOn(page, 1)).toEqual(photoIds.slice(0, 2).filter((id) => id !== photoId))
  expect((await steps(page)).names).toEqual([movedStep])
  await expect(page.locator('[data-aimed]')).toHaveCount(0)
  await capture(page, 'move-photo-done')
  await page.keyboard.press('Control+z')
  await expect.poll(() => bookOf(page)).toEqual(before)
})

test('holding over a thumbnail opens its pages, and the photo can land on either', async ({
  desk,
}) => {
  const { page } = await desk.open(twoOnEach)
  const current = page.getByRole('navigation', { name: 'Pages' }).locator('[aria-current]')
  const photoId = await pickUp(page)
  await carryTo(page, 'Pages 4 and 5', 'right')
  await page.waitForTimeout(300)
  await expect(current).toHaveAccessibleName('Pages 2 and 3')
  await expect(current).toHaveAccessibleName('Pages 4 and 5')
  const onLeft = await at(page, -200, 300)
  await page.mouse.move(onLeft.x, onLeft.y, { steps: 5 })
  await capture(page, 'move-photo-opened')
  await page.mouse.up()
  await expect.poll(() => heldOn(page, 3)).toEqual([photoId])
  expect(await heldOn(page, 1)).toHaveLength(1)
  await page.keyboard.press('Control+z')
  await expect.poll(() => heldOn(page, 1)).toHaveLength(2)

  await thumbnail(page, 'Pages 2 and 3').click()
  await pickUp(page)
  await carryTo(page, 'Pages 4 and 5', 'right')
  await expect(current).toHaveAccessibleName('Pages 4 and 5')
  const outside = (await page.getByRole('region', { name: 'Page tools' }).boundingBox())!
  await page.mouse.move(outside.x + outside.width / 2, outside.y + 5, { steps: 5 })
  await page.mouse.up()
  expect(await heldOn(page, 1)).toHaveLength(2)
  expect(await heldOn(page, 4)).toHaveLength(2)
})

test('a photo dropped on a photo of another page swaps with it in one step', async ({ desk }) => {
  const { page, photoIds } = await desk.open(twoOnEach)
  const current = page.getByRole('navigation', { name: 'Pages' }).locator('[aria-current]')
  const before = await bookOf(page)
  const target = (await photosOf(page, 2)).find(({ photoId }) => photoId === photoIds[2])!
  const dragAcross = async (below: number) => {
    const photoId = await pickUp(page, below)
    await carryTo(page, 'Pages 4 and 5', 'right')
    await expect(current).toHaveAccessibleName('Pages 4 and 5')
    const to = await at(page, center(target).x, center(target).y)
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await page.mouse.move(to.x + 1, to.y)
    await page.mouse.up()
    expect(photoId).toBe(photoIds[0])
    await expect.poll(() => heldOn(page, 4)).toEqual([photoId, photoIds[3]])
    expect(await heldOn(page, 1)).toEqual([photoIds[2], photoIds[1]])
    expect(await steps(page)).toEqual({ names: ['Swap photos'], position: 1 })
    await page.keyboard.press('Control+z')
    await expect.poll(() => bookOf(page)).toEqual(before)
  }
  await dragAcross(0.25)
  await thumbnail(page, 'Pages 2 and 3').click()
  const [frame] = await photosOf(page)
  const grip = await at(page, center(frame!).x, center(frame!).y)
  await page.mouse.click(grip.x, grip.y)
  await page.waitForTimeout(700)
  await dragAcross(0)
})

test('photos dragged from the strip land on the page under the pointer', async ({ desk }) => {
  const { page, photoIds } = await desk.open(
    ({ book }) => frameOn(book, null, { x: 100, y: 100, width: 200, height: 150 }, 4),
    { photos: 2 },
  )
  const target = thumbnail(page, 'Pages 4 and 5')
  const box = (await target.boundingBox())!
  const right = { x: box.width * 0.75, y: box.height / 2 }
  for (const [index, name] of ['sample-1.jpg', 'sample-2.jpg'].entries()) {
    await page.getByRole('button', { name }).dragTo(target, { targetPosition: right })
    await expect.poll(() => heldOn(page, 4)).toHaveLength(index + 1)
  }
  expect((await heldOn(page, 4)).toSorted()).toEqual(photoIds.toSorted())
  expect((await steps(page)).names).toEqual(['Place photo', 'Place photo'])
  await expect(page.locator('[data-aimed]')).toHaveCount(0)
})

async function moveByKeys(page: Page, number: string) {
  const photo = page.getByRole('list', { name: 'On this page' }).getByRole('button').first()
  await photo.focus()
  await page.getByRole('button', { name: 'Move to page…' }).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Move photo to page' })
  await expect(dialog.getByLabel('Page number')).toBeFocused()
  await page.keyboard.type(number)
  return dialog
}

test('the same move by keyboard, with a page number', async ({ desk }) => {
  const { page } = await desk.open(twoOnEach)
  const dialog = await moveByKeys(page, '99')
  await expect(dialog.getByRole('button', { name: 'Move' })).toBeDisabled()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('5')
  await capture(page, 'move-photo-dialog')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => heldOn(page, 4)).toHaveLength(3)
  expect(await heldOn(page, 1)).toHaveLength(1)
  expect((await steps(page)).names).toEqual([movedStep])
})

test('locked pages refuse a photo from the page, the strip and the menu', async ({ desk }) => {
  const { page } = await desk.open((made) => [
    ...twoOnEach(made),
    { type: 'changePage', pageId: made.book.pages[4]!.id, values: { locked: true } },
  ])
  const before = await bookOf(page)
  const notice = page.getByText(lockedNotice)
  const refused = async () => {
    await expect(notice).toBeVisible()
    expect(await bookOf(page)).toEqual(before)
    await thumbnail(page, 'Pages 2 and 3').click()
    await expect(notice).toHaveCount(0)
  }
  await pickUp(page)
  await carryTo(page, 'Pages 4 and 5', 'right')
  await page.mouse.up()
  await refused()
  const box = (await thumbnail(page, 'Pages 4 and 5').boundingBox())!
  await page
    .getByRole('button', { name: 'sample-1.jpg' })
    .dragTo(thumbnail(page, 'Pages 4 and 5'), {
      targetPosition: { x: box.width * 0.75, y: box.height / 2 },
    })
  await refused()
  await moveByKeys(page, '5')
  await page.keyboard.press('Enter')
  await refused()
})

app('a book open for viewing only refuses with its message', async ({ started }, info) => {
  await makeBook(started.home, 'Holiday', (book) => {
    const photo = photoRecord('a'.repeat(64))
    const plain = applyCommands(book, [{ type: 'putPhotos', photos: [photo] }])
    return [
      { type: 'putPhotos', photos: [photo] },
      ...frameOn(plain, photo.id, { x: 100, y: 100, width: 200, height: 150 }, 0),
    ]
  })
  await answerDialogs(started.app, [bookPath(info, 'Holiday')])
  const open = started.home.getByRole('button', { name: 'Open book' })
  await newWindow(started.app, () => open.click())
  const other = await start(info, { data: 'other' })
  await answerDialogs(other.app, [bookPath(info, 'Holiday')])
  const viewing = await newWindow(other.app, () =>
    other.home.getByRole('button', { name: 'Open book' }).click(),
  )
  await expect(viewing.getByText('This book is open somewhere else')).toBeVisible()
  await moveByKeys(viewing, '5')
  await viewing.keyboard.press('Enter')
  await expect(viewing.getByText('This book is open for viewing only')).toBeVisible()
  await other.app.close()
})
