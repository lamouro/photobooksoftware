import { expect, type Page, type TestInfo } from '@playwright/test'
import {
  type Book,
  fitView,
  isBook,
  type PhotoFrame,
  type Point,
  printedBox,
  spreadsOf,
  toScreen,
} from '@photobook/core'
import { BookFile } from '../src/main/books/book-file.ts'
import {
  answerDialogs,
  bookPath,
  capture,
  closeWindow,
  dropFiles,
  newWindow,
  shoot,
  test,
} from './app.ts'

const canvas = (page: Page) => page.getByRole('application')
const placed = (page: Page) => page.getByRole('list', { name: 'On this page' })

async function saved(page: Page, info: TestInfo): Promise<{ book: Book; stored: string[] }> {
  await expect(page).toHaveTitle('Our summer – Saved')
  const file = new BookFile(bookPath(info, 'Our summer'), true)
  const { book } = file.read(99)
  if (!isBook(book)) throw new Error('The saved book is broken')
  const stored = Object.values(book.photos)
    .filter(({ fingerprint }) => file.photos.has(fingerprint, 'original'))
    .map(({ id }) => id)
  file.close()
  return { book, stored }
}

const framesOn = (book: Book, index: number) =>
  (book.pages[index]?.objects ?? []).filter(
    (object): object is PhotoFrame => object.kind === 'photo',
  )

test('a book is made, filled, changed, closed and found again', async ({ started }, info) => {
  const { app, home } = started
  const paths = await shoot(info.outputPath('camera'), 12)

  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /8 × 10/ }).check()
  await home.getByRole('radio', { name: /Blank pages/ }).check()
  await capture(home, 'journey-1-new-book')
  let page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  await expect(page).toHaveTitle('Our summer – Saved')

  const at = async (point: Point, spreadIndex: number) => {
    const { book } = await saved(page, info)
    const spread = spreadsOf(book)[spreadIndex]
    const box = await canvas(page).boundingBox()
    if (!spread || !box) throw new Error('Nothing is open')
    return toScreen(fitView(printedBox(book, spread), box, 44), point)
  }
  const dragOnCanvas = async (from: Point, to: Point) => {
    const box = await canvas(page).boundingBox()
    if (!box) throw new Error('No canvas')
    await page.mouse.move(box.x + from.x, box.y + from.y)
    await page.mouse.down()
    await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 8 })
    await page.mouse.up()
  }

  await answerDialogs(app, paths.slice(0, 10))
  await page.getByRole('button', { name: 'Add photos' }).last().click()
  await expect(page.getByRole('listbox', { name: '10 photos', exact: true })).toBeVisible()
  await capture(page, 'journey-2-photos')

  const photos = page.getByRole('listbox').getByRole('option')
  const place = async (index: number, targetPosition: Point) => {
    await photos.nth(index).dragTo(canvas(page), { targetPosition, steps: 5 })
    await expect(
      photos.nth(index).getByRole('button', { name: 'Used 1 time. Show the page' }),
    ).toBeVisible()
  }
  await place(0, await at({ x: 200, y: 200 }, 0))
  await place(1, await at({ x: 300, y: 550 }, 0))
  await expect(placed(page).getByRole('button')).toHaveCount(2)

  await page.getByRole('button', { name: 'Next pages' }).click()
  await place(2, await at({ x: -300, y: 300 }, 1))
  await dropFiles(page, canvas(page), paths.slice(10), await at({ x: 250, y: 300 }, 1))
  await expect(placed(page).getByRole('button')).toHaveCount(3)
  await expect(page.getByRole('listbox', { name: '12 photos', exact: true })).toBeVisible()
  await capture(page, 'journey-3-placed')

  const before = framesOn((await saved(page, info)).book, 1)[0]
  if (!before) throw new Error('No photo on page 2')
  const middle = { x: before.x + before.width / 2 - 576, y: before.y + before.height / 2 }
  const end = { x: middle.x + 40, y: middle.y - 90 }
  await dragOnCanvas(await at(middle, 1), await at(end, 1))
  const onPage2 = async () => framesOn((await saved(page, info)).book, 1)[0]
  await expect.poll(async () => (await onPage2())?.y).toBeLessThan(before.y - 60)

  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Accept crop' })).toBeVisible()
  for (let step = 0; step < 8; step += 1) await page.keyboard.press('+')
  await dragOnCanvas(await at(end, 1), await at({ x: end.x + 30, y: end.y + 20 }, 1))
  await capture(page, 'journey-4-crop')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await onPage2())?.crop.zoom).toBeGreaterThan(1.3)
  const cropped = await onPage2()
  expect(cropped?.crop.x).toBeLessThan(0.5)

  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect.poll(onPage2).toEqual(before)
  await page.keyboard.press('Control+y')
  await page.keyboard.press('Control+y')
  await expect.poll(onPage2).toEqual(cropped)
  await capture(page, 'journey-5-done')

  const { book } = await saved(page, info)
  await closeWindow(app, page)
  await capture(home, 'journey-6-home')
  await answerDialogs(app, [bookPath(info, 'Our summer')])
  page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await expect(page.getByRole('listbox', { name: '12 photos', exact: true })).toBeVisible()
  await expect(placed(page).getByRole('button')).toHaveCount(2)
  await page.getByRole('button', { name: 'Next pages' }).click()
  await expect(placed(page).getByRole('button')).toHaveCount(3)
  await capture(page, 'journey-7-reopened')

  const again = await saved(page, info)
  expect(again.book).toEqual(book)
  const used = again.book.pages.flatMap((_, index) => framesOn(again.book, index))
  expect(used).toHaveLength(5)
  for (const { photoId } of used) expect(again.stored).toContain(photoId)

  await home.evaluate(() => window.settings.change({ nudge: 7, showGuides: false }))
  await expect(page.getByRole('button', { name: /guides/i, pressed: false })).toBeVisible()
  await placed(page).getByRole('button', { name: /IMG_3/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await onPage2())?.y).toBeCloseTo((cropped?.y ?? 0) + 7)
})
