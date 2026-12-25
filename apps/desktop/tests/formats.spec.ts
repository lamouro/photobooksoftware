import { readdirSync, writeFileSync } from 'node:fs'
import type { OpenedBook } from '../src/shared/books.ts'
import { expect, type Page } from '@playwright/test'
import { cmyk, PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { includedProfiles, makeSpec } from '@photobook/core'
import { answerDialogs, capture, makeInWindow, newWindow, test } from './app.ts'
import { bookOf, test as deskTest } from './editor/desk.ts'

const slow = { timeout: 90_000 }
const inDialog = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true })
const bookIn = (page: Page) =>
  page.evaluate(async () => (await window.books.current()) as OpenedBook).then(({ book }) => book)

async function openCheck(page: Page) {
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Check a PDF' }).click()
}

async function writePdf(path: string, count: number, isWrong: boolean) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.HelveticaBold)
  for (let index = 0; index < count; index++) {
    const page = pdf.addPage(isWrong && index === 3 ? [612, 792] : [585, 738])
    page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: cmyk(0.1, 0.1, 0.3, 0) })
    page.drawCircle({ x: 292, y: 300, size: 120, color: rgb(0.1, 0.4, 0.6) })
    if (isWrong) page.drawText(`Page ${index + 1}`, { x: 60, y: 600, size: 40, font })
  }
  writeFileSync(path, await pdf.save())
}

test('a finished PDF is checked, and its pages become pages of the book', async ({
  started,
}, info) => {
  test.setTimeout(240_000)
  const { app } = started
  const page = await makeInWindow(started, 'Trip')
  const wrong = info.outputPath('Finished book.pdf')
  await writePdf(wrong, 19, true)
  await answerDialogs(app, [wrong])
  await openCheck(page)
  await capture(page, 'pdf-start')
  await inDialog(page, 'Choose a PDF').click()
  const report = page.getByRole('region', { name: 'Finished book.pdf' })
  await expect(report).toContainText('It has too few pages. The least is 20.', slow)
  await expect(report).toContainText('Helvetica')
  await capture(page, 'pdf-report')
  await report.getByLabel('Pages', { exact: true }).selectOption('some')
  await report.getByLabel('From page').fill('2')
  await report.getByLabel('To page').fill('4')
  await inDialog(page, 'Place as pictures').click()
  await expect(page.getByRole('dialog')).toContainText('3 pages placed in your book.', slow)
  await capture(page, 'pdf-placed')
  await inDialog(page, 'Close').click()
  await expect(page).toHaveTitle('Trip – Saved')
  const { pages, photos } = await bookIn(page)
  expect(pages).toHaveLength(20)
  const placed = pages
    .slice(0, 4)
    .map(({ objects: [object] }) =>
      object?.kind === 'photo' && object.photoId ? photos[object.photoId] : null,
    )
  expect(placed.map((photo) => photo?.name)).toEqual([
    'Finished book page 2.jpg',
    'Finished book page 3.jpg',
    'Finished book page 4.jpg',
    undefined,
  ])
  expect(placed[0]).toMatchObject({ width: 2438, height: 3075, sourceKind: 'pdf' })
  expect(placed[0]?.enhance).toBeUndefined()
  await capture(page, 'pdf-in-book')

  const garbage = info.outputPath('Letter.pdf')
  writeFileSync(garbage, 'Dear reader')
  await answerDialogs(app, [garbage])
  await openCheck(page)
  await inDialog(page, 'Choose a PDF').click()
  await expect(page.getByRole('dialog')).toContainText('isn’t a PDF that can be read', slow)
  await expect(inDialog(page, 'Place as pictures')).toHaveCount(0)
  await capture(page, 'pdf-refused')
})

test('an ISBN is checked and drawn on the back, and an e-book is made', async ({ started }) => {
  test.setTimeout(180_000)
  const page = await makeInWindow(started, 'Trip')
  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  const field = page.getByLabel('ISBN', { exact: true })
  await field.fill('978-3-16-148410-1')
  await expect(page.getByText('One of the digits is wrong.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add barcode' })).toBeDisabled()
  await field.fill('978-3-16-148410-0')
  await page.getByRole('button', { name: 'Add barcode' }).click()
  await expect(page.getByRole('button', { name: 'Replace barcode' })).toBeVisible()
  await capture(page, 'barcode')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByText('E-book', { exact: true }).click()
  await expect(page.getByText('Makes one EPUB file with 20 pages.')).toBeVisible()
  await capture(page, 'export-ebook')
  await inDialog(page, 'Export').click()
  await expect(page.getByRole('dialog')).toContainText('Your e-book is ready.', slow)
  await expect(page.getByRole('dialog')).toContainText('Trip.epub')
})

async function newBook(page: Page, name: RegExp) {
  await page.evaluate(() => harness.newBook())
  await page.getByRole('radio', { name }).check()
}

const start = async (page: Page) => {
  await page.getByRole('radio', { name: /Blank pages/ }).check()
  await page.getByRole('button', { name: 'Create book' }).click()
  await expect(page.getByRole('application')).toBeVisible()
}

const nothingSelected = (page: Page) => page.keyboard.press('Escape')

deskTest('a magazine opens with a masthead and keeps its issue on it', async ({ desk }) => {
  const { page } = desk
  await newBook(page, /^Magazine/)
  await expect(page.getByText('Holds 24 to 240 pages, in steps of 4.')).toBeVisible()
  await page.screenshot({ path: 'dist/screens/new-magazine.png' })
  await start(page)
  const book = await bookOf(page)
  expect(book.pages).toHaveLength(24)
  expect(book.cover.objects.some(({ kind }) => kind === 'text')).toBe(true)
  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  await page.getByLabel('Issue number').fill('No. 7')
  await expect.poll(async () => (await bookOf(page)).issue?.number).toBe('No. 7')
  await page.screenshot({ path: 'dist/screens/magazine-cover.png' })
})

deskTest('a planner gets a page for every day of a leap year', async ({ desk }) => {
  const { page } = desk
  await newBook(page, /^Medium notebook/)
  await start(page)
  await nothingSelected(page)
  await page.getByLabel('Every page is').selectOption('diary')
  await page.getByLabel('First day').fill('2028-01-01')
  await page.screenshot({ path: 'dist/screens/notebook-diary.png' })
  await page.getByRole('button', { name: 'Add pages for the whole year' }).click()
  await expect(page.getByText('The whole year fits.')).toBeVisible()
  expect((await bookOf(page)).pages.length).toBeGreaterThanOrEqual(366)
  await page.getByLabel('Every page is').selectOption('week')
  await page
    .getByRole('button', { name: /^Pages 2/ })
    .first()
    .click()
  await page.waitForTimeout(3000)
  await page.screenshot({ path: 'dist/screens/notebook-week.png' })
})

deskTest('wall art takes its own size and every edge style', async ({ desk }) => {
  const { page } = desk
  await newBook(page, /^Wall art/)
  await page.getByLabel('Wall art size').selectOption('24 × 36 in')
  await page.getByLabel('Direction').selectOption('wide')
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('36 in')
  await page.getByLabel('Height', { exact: true }).fill('61 in')
  await expect(page.getByLabel('Height', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await page.getByLabel('Height', { exact: true }).fill('30 in')
  await page.getByLabel('Width', { exact: true }).fill('40 in')
  await page.getByLabel('Title').focus()
  await expect(page.getByLabel('Wall art size')).toHaveValue('own')
  await page.screenshot({ path: 'dist/screens/new-wall.png', fullPage: true })
  await page.getByRole('button', { name: 'Create book' }).click()
  await expect(page.getByRole('application')).toBeVisible()
  const book = await bookOf(page)
  expect(book.pages).toHaveLength(1)
  expect(book.spec.trim).toEqual({ width: 2880, height: 2160 })
  await expect(page.getByRole('button', { name: 'Previous pages' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Next pages' })).toBeDisabled()
  await nothingSelected(page)
  for (const edge of ['mirror', 'none', 'wrap', 'color']) {
    await page.getByLabel('Edge style').selectOption(edge)
    await expect.poll(async () => (await bookOf(page)).wall?.edge).toBe(edge)
    await page.screenshot({ path: `dist/screens/wall-${edge}.png` })
  }
  await expect(page.getByLabel('Edge color')).toBeVisible()
})

test('wall art is exported as one file', async ({ started }, info) => {
  test.setTimeout(180_000)
  const { app, home } = started
  const spec = makeSpec({
    size: 'wall',
    cover: 'softcover',
    paper: 'standard',
    profile: includedProfiles[0]!,
    trim: { width: 576, height: 720 },
  })
  const page = await newWindow(app, () =>
    home.evaluate(async (chosen) => {
      const reply = await window.books.create({ spec: chosen, title: 'Harbour', author: '' })
      if (reply?.opened) await window.books.show(reply.sessionId)
    }, spec),
  )
  await page.getByLabel('Edge style').selectOption('color')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Print as wall art' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'E-book' })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Draft', exact: true, includeHidden: true }),
  ).toBeDisabled()
  await capture(page, 'export-wall')
  await inDialog(page, 'Export').click()
  await expect(page.getByRole('dialog')).toContainText('Your wall art is ready', slow)
  await capture(page, 'export-wall-done')
  await inDialog(page, 'Close').click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByText('More options').click()
  await page.getByLabel('Format').selectOption('tiff')
  await inDialog(page, 'Export').click()
  await expect(page.getByRole('dialog')).toContainText('Harbour.tiff', slow)
  const folder = info.outputPath('documents', 'Photo Books', 'Harbour exports')
  expect(readdirSync(folder).toSorted()).toEqual(['Harbour.pdf', 'Harbour.tiff'])
})
