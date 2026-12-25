import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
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
import { inspect } from '../../../packages/export/tests/inspector.ts'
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
import { shootHoliday } from './holiday.ts'
import { openPageSettings, togglePrecise } from './reach.ts'

const canvas = (page: Page) => page.getByRole('application')
const placed = (page: Page) => page.getByRole('list', { name: 'On this page' })

async function saved(
  page: Page,
  info: TestInfo,
  title = 'Our summer',
): Promise<{ book: Book; stored: string[] }> {
  await expect(page).toHaveTitle(`${title} – Saved`)
  const file = BookFile.open(bookPath(info, 'Our summer'), true)
  const { book } = file.read()
  if (!isBook(book)) throw new Error('The saved book is broken')
  const stored = Object.values(book.photos)
    .filter(({ fingerprint }) => file.photos.has(fingerprint, 'original'))
    .map(({ id }) => id)
  file.close()
  return { book, stored }
}

async function finishBook(page: Page, info: TestInfo): Promise<void> {
  const button = (name: string) => page.getByRole('dialog').getByRole('button', { name })
  const check = page.getByRole('complementary', { name: 'Book check' })
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(check.getByRole('status')).toContainText('to fix before printing')
  await capture(page, 'journey-8-check')
  await check.getByRole('button', { name: 'Show, Page 4' }).click()
  await expect(page.getByRole('button', { name: 'Pages 4 and 5' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await check.getByRole('button', { name: 'Show, Page 2', exact: true }).click()
  await check
    .getByRole('button', { name: /^Enter new size/ })
    .first()
    .click()
  for (const [label, size] of Object.entries(sizes)) await page.getByLabel(label).fill(size)
  await capture(page, 'journey-9-measurements')
  await button('Save measurements').click()
  await expect(check.getByRole('status')).toHaveText(/^1 warning, \d+ notes$/)
  await page.getByRole('button', { name: 'Close the check' }).click()

  await page.keyboard.press('F5')
  const preview = page.getByRole('dialog', { name: 'Preview' })
  await expect(preview.getByRole('img')).toHaveAccessibleName('Pages 2 and 3 of 20')
  await expect(preview.locator('[aria-busy="false"]')).toBeVisible()
  await capture(page, 'journey-10-preview')
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)

  const folder = join(info.outputPath('documents', 'Photo Books'), 'Our summer exports')
  await page.keyboard.press('Control+e')
  await expect(page.getByText(/^Makes pages.pdf with 20 pages, cover.pdf/)).toBeVisible()
  await capture(page, 'journey-11-export')
  await button('Export').click()
  await expect(page.getByRole('dialog')).toContainText(
    'Your book is ready to send to a printer.',
    slow,
  )
  await capture(page, 'journey-12-exported')
  expect(readdirSync(folder).toSorted()).toEqual(['cover.pdf', 'order-notes.txt', 'pages.pdf'])
  await button('What next').click()
  await capture(page, 'journey-13-printer')
  await button('Close').click()

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByText('Open in Illustrator').click()
  await button('Export').click()
  await expect(page.getByRole('dialog')).toContainText('Your Illustrator folder is ready.', slow)
  await capture(page, 'journey-14-illustrator')
  await button('Close').click()
  const illustrator = readdirSync(join(folder, 'Our summer for Illustrator'))
  expect(illustrator).toEqual(
    expect.arrayContaining(['Build in Illustrator.jsx', 'book.pdf', 'cover.pdf', 'photos']),
  )
  expect(readdirSync(join(folder, 'Our summer for Illustrator', 'photos'))).toHaveLength(5)

  const { pages, intent, suspicious } = await inspect(join(folder, 'pages.pdf'))
  expect(pages.map(({ images }) => images.length).slice(0, 4)).toEqual([2, 1, 2, 0])
  expect(new Set(pages.map(({ media }) => media.join()))).toEqual(new Set(['0,0,585,738']))
  expect(pages).toHaveLength(20)
  expect(intent.kind).toBe('/GTS_PDFX')
  expect(suspicious).toEqual([])
  const cover = await inspect(join(folder, 'cover.pdf'))
  expect(cover.pages.map(({ media }) => media)).toEqual([[0, 0, 1188, 738]])
}

const slow = { timeout: 90_000 }

const sizes = {
  'Exported page width': '8.125',
  'Exported page height': '10.25',
  'Exported cover width': '16.5',
  'Exported cover height': '10.25',
  'Spine width': '0.25',
}

const framesOn = (book: Book, index: number) =>
  (book.pages[index]?.objects ?? []).filter(
    (object): object is PhotoFrame => object.kind === 'photo',
  )

test('a book is made, filled, changed, closed and found again', async ({ started }, info) => {
  test.setTimeout(240_000)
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
  const message = page.getByRole('status').filter({ hasText: '10 added' })
  await message.hover()
  await page.waitForTimeout(6500)
  await expect(message).toBeVisible()
  await canvas(page).hover()
  await expect(message).toHaveCount(0, { timeout: 8000 })

  const photos = page.getByRole('listbox').getByRole('option')
  const place = async (index: number, targetPosition: Point) => {
    await photos.nth(index).dragTo(canvas(page), { targetPosition })
    await expect(photos.nth(index).getByTitle('Used 1 time. Show the page')).toBeVisible()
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

  await finishBook(page, info)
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

  await togglePrecise(page)
  const guides = (checked: boolean) =>
    page.getByRole('menuitemcheckbox', { name: /^Guides/, checked })
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await expect(guides(true)).toBeVisible()
  await home.evaluate(() => window.settings.change({ nudge: 7, showGuides: false }))
  await expect(guides(false)).toBeVisible()
  await page.keyboard.press('Escape')
  await placed(page).getByRole('button', { name: /IMG_3/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await onPage2())?.y).toBeCloseTo((cropped?.y ?? 0) + 7)
})

test('a book is drafted from 40 photos, designed, written and exported', async ({
  started,
}, info) => {
  test.setTimeout(300_000)
  const { app, home } = started
  const paths = await shootHoliday(info.outputPath('camera'), 40)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /Sort my photos into pages/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  await answerDialogs(app, paths)
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  const start = dialog.getByRole('button', { name: 'Sort into pages' })
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await start.click()
  await expect(page.getByText(/^Sorted \d+ photos/)).toBeVisible(slow)
  await expect(page.locator('.banner')).toHaveCount(1)
  await page.waitForTimeout(1500)
  await capture(page, 'made-1-drafted')
  await page.getByRole('button', { name: 'Got it' }).click()
  await expect(page.locator('.banner')).toHaveCount(0)
  const drafted = (await saved(page, info)).book

  const strip = page.getByRole('navigation', { name: 'Pages' })
  await strip.getByRole('button', { name: 'Pages 6 and 7' }).click()
  await page.getByRole('tab', { name: 'Layouts' }).click()
  await page.getByRole('region', { name: '2 photos' }).getByRole('button').first().click()
  await page.waitForTimeout(1000)
  await capture(page, 'made-2-layout')
  const arranged = (await saved(page, info)).book
  expect(arranged.pages[6]?.layoutId).not.toBe(drafted.pages[6]?.layoutId)

  await page.getByRole('tab', { name: 'Themes' }).click()
  await page.getByRole('radio', { name: 'Orchard' }).check()
  await expect.poll(async () => (await saved(page, info)).book.theme?.name).toBe('Orchard')
  await page.waitForTimeout(1000)
  await capture(page, 'made-3-theme')

  await canvas(page).focus()
  await page.keyboard.press('t')
  await page.keyboard.type('Low tide, just after lunch')
  await page.getByLabel('Style', { exact: true }).selectOption('Caption')
  await page.waitForTimeout(500)
  await capture(page, 'made-4-caption')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  const opener = arranged.pages.findIndex(({ id }) => id === arranged.chapters[1]?.startPageId)
  const left = opener + (opener % 2)
  await strip.getByRole('button', { name: `Pages ${left} and ${left + 1}` }).click()
  await placed(page)
    .getByRole('button', { name: /Chapter name/ })
    .focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('The long way home')
  await page.waitForTimeout(500)
  await capture(page, 'made-5-title')
  await page.keyboard.press('Escape')
  const written = JSON.stringify((await saved(page, info)).book.stories)
  expect(written).toContain('Low tide, just after lunch')
  expect(written).toContain('The long way home')

  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  await openPageSettings(page)
  await page.getByRole('complementary').getByLabel('Title', { exact: true }).fill('Summer up north')
  await page.waitForTimeout(500)
  await capture(page, 'made-6-cover')
  await placed(page)
    .getByRole('button', { name: /Book title/ })
    .first()
    .focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.type(', with everyone')
  await page.waitForTimeout(500)
  await capture(page, 'made-7-cover-typing')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await strip.getByRole('button', { name: 'Pages 6 and 7' }).click()
  await page.keyboard.press('Control+f')
  await page.getByLabel('Find', { exact: true }).fill('with everyone')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Cover', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await capture(page, 'made-8-found')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  const button = (name: string) => page.getByRole('dialog').getByRole('button', { name })
  const check = page.getByRole('complementary', { name: 'Book check' })
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(check.getByRole('status')).toContainText('to fix before printing')
  await page.waitForTimeout(1000)
  await capture(page, 'made-9-check')
  await check
    .getByRole('button', { name: /^Enter new size/ })
    .first()
    .click()
  for (const [label, size] of Object.entries(sizes)) await page.getByLabel(label).fill(size)
  await button('Save measurements').click()
  await expect(check.getByRole('status')).not.toContainText('to fix')
  await expect(check).not.toContainText('runs into the fold')
  await expect(check).not.toContainText('very close to an edge')
  await capture(page, 'made-10-checked')
  await page.keyboard.press('Control+e')
  await button('Export').click()
  await expect(page.getByRole('dialog')).toContainText(
    'Your book is ready to send to a printer.',
    slow,
  )
  await capture(page, 'made-11-exported')
  await button('Close').click()
  const folder = join(info.outputPath('documents', 'Photo Books'), 'Summer up north exports')
  const { pages, suspicious } = await inspect(join(folder, 'pages.pdf'))
  expect(pages).toHaveLength(arranged.pages.length)
  expect(suspicious).toEqual([])
  const words = async (file: string) => {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const pdf = await getDocument({ data: new Uint8Array(readFileSync(join(folder, file))) })
      .promise
    const found: string[] = []
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const { items } = await (await pdf.getPage(index)).getTextContent()
      found.push(items.map((item) => ('str' in item ? item.str : '')).join(' '))
    }
    return found.join(' ')
  }
  const inside = await words('pages.pdf')
  expect(inside).toContain('Low tide, just after lunch')
  expect(inside).toContain('The long way home')
  expect(await words('cover.pdf')).toContain('Summer up north, with everyone')
})
