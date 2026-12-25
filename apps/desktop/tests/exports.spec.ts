import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import type { ExportReply } from '../src/shared/exports.ts'
import { capture, type Desk, measured, test } from './check/desk.ts'

const exportsIn = (documents: string) => join(documents, 'Trip exports')
const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const choose = (page: Page, name: string) =>
  page.getByRole('radio', { name }).check({ force: true })
const slow = { timeout: 100_000 }

async function waitForStart(page: Page) {
  await expect(button(page, 'Export')).toBeEnabled({ timeout: 30_000 })
}

const estimated = { ...measured, profile: { ...measured.profile, exportedCover: null } }

test('print files are made, listed and handed to the printer page', async ({ desk }) => {
  test.setTimeout(240_000)
  const { app, page, documents } = desk
  await app.evaluate(({ shell }) => {
    const calls: string[] = []
    Object.assign(globalThis, { calls })
    shell.showItemInFolder = (path) => void calls.push(path)
    shell.openExternal = async (address) => void calls.push(address)
  })
  await desk.open({ name: 'export' })
  await expect(page.getByText('Checking your book')).toBeVisible()
  await capture(page, 'export-checking')
  await waitForStart(page)
  await expect(page.getByText('Makes pages.pdf with 20 pages, cover.pdf')).toBeVisible()
  await capture(page, 'export-print')
  await button(page, 'Export').click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(page.getByText(/% done/)).toBeVisible(slow)
  await capture(page, 'export-working')
  await expect(dialog(page)).toContainText('Your book is ready to send to a printer.', slow)
  await capture(page, 'export-done')
  const names = ['cover.pdf', 'order-notes.txt', 'pages.pdf']
  expect(readdirSync(exportsIn(documents)).toSorted()).toEqual(names)
  await button(page, 'Show files').click()
  await button(page, 'What next').click()

  await expect(dialog(page)).toContainText('cover.pdf')
  for (const { name, value } of await page.evaluate(() => screens.checklist())) {
    await expect(dialog(page)).toContainText(name)
    await expect(dialog(page)).toContainText(value)
  }
  await button(page, 'Open upload page').click()
  const calls = await app.evaluate(() => (globalThis as unknown as { calls: string[] }).calls)
  expect(calls[0]?.startsWith(exportsIn(documents))).toBe(true)
  expect(calls[1]).toMatch(/^https:/)
  await page.getByLabel('Order number').fill('TEST-1042')
  await page.getByLabel('Order date').fill('2026-03-14')
  await capture(page, 'printer')
  await button(page, 'Save order').click()
  await expect(page.getByText('TEST-1042, Mar 14, 2026')).toBeVisible()
  await expect(button(page, 'Save order')).toBeDisabled()
  await capture(page, 'printer-order')
  expect(await page.evaluate(() => screens.book().orders)).toMatchObject([
    { number: 'TEST-1042', placedOn: '2026-03-14' },
  ])
  await button(page, 'Remove order TEST-1042').click()
  await expect(page.getByText('TEST-1042, Mar 14, 2026')).toHaveCount(0)
})

test('each other choice makes its files and never replaces one', async ({ desk }) => {
  test.setTimeout(240_000)
  const { page, documents } = desk
  await desk.open({ name: 'export' })
  await choose(page, 'Share or proof')
  await page.getByText('More options').click()
  await page.getByLabel('Show as').selectOption('spreads')
  await page.getByLabel('Watermark').fill('Proof')
  await page.getByLabel('Pages', { exact: true }).selectOption('some')
  await page.getByLabel('From page').fill('9')
  await page.getByLabel('To page').fill('4')
  await expect(page.getByText('Choose pages between 1 and 20')).toBeVisible()
  await expect(button(page, 'Export')).toBeDisabled()
  await capture(page, 'export-bad-range')
  await page.getByLabel('From page').fill('2')
  await expect(page.getByText('Makes one PDF with 3 pages, shown as spreads.')).toBeVisible()
  await capture(page, 'export-share')
  const folder = exportsIn(documents)
  const finish = async (words: string) => {
    await button(page, 'Export').click()
    await expect(dialog(page)).toContainText(words, slow)
  }
  await finish('Your PDF is ready to share.')
  const [shared = ''] = readdirSync(folder)
  const { mtimeMs } = statSync(join(folder, shared))

  const again = () => page.evaluate(() => screens.show({ name: 'none' }))
  const reopen = async (choice: string) => {
    await again()
    await page.evaluate(() => screens.show({ name: 'export' }))
    await choose(page, choice)
    await page.getByText('More options').click()
  }
  await reopen('Share or proof')
  await finish('Your PDF is ready to share.')
  expect(readdirSync(folder)).toHaveLength(2)
  expect(statSync(join(folder, shared)).mtimeMs).toBe(mtimeMs)

  await reopen('Pictures')
  await page.getByLabel('Format').selectOption('png')
  await page.getByRole('slider', { name: 'Sharpness' }).fill('72')
  await capture(page, 'export-pictures')
  await finish('Your pictures are ready.')
  await capture(page, 'export-pictures-done')

  await reopen('Open in Illustrator')
  await page.getByRole('switch', { name: 'Embed the photos' }).press('Space')
  await capture(page, 'export-illustrator')
  await finish('Your Illustrator folder is ready.')

  await reopen('Move to another PC')
  await capture(page, 'export-copy')
  await finish('Your complete copy is ready.')
  expect(readdirSync(folder)).toHaveLength(5)
  expect(existsSync(join(folder, 'Trip.pbook'))).toBe(true)
})

test('cancel leaves nothing behind', async ({ desk }) => {
  const { page, documents } = desk
  await desk.open({ name: 'export' })
  await waitForStart(page)
  await button(page, 'Export').click()
  await expect(page.getByText(/% done/)).toBeVisible(slow)
  await button(page, 'Cancel').press('Enter')
  await expect(dialog(page)).toContainText('Export cancelled. No files were made.', slow)
  await capture(page, 'export-cancelled')
  expect(existsSync(exportsIn(documents))).toBe(false)
  await button(page, 'Back').click()
  await expect(button(page, 'Export')).toBeVisible()
})

test('problems stop a print, and only the cover when it has no size', async ({ desk }) => {
  const { page } = desk
  await desk.open({ name: 'export' }, { withoutOriginals: true })
  await expect(
    page.getByText(/^\d+ photos? can’t be found at full size, so the book can’t be printed yet\.$/),
  ).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/^Fix \d+ problem/)).toHaveCount(0)
  await expect(button(page, 'Find photos')).toBeVisible()
  await expect(button(page, 'Export')).toBeDisabled()
  await capture(page, 'export-blocked')
  await button(page, 'Show pages').click()
  await expect(page.getByRole('complementary', { name: 'Book check' })).toBeVisible()
  await page.evaluate(() => screens.show({ name: 'export' }))
  await choose(page, 'Open in Illustrator')
  await button(page, 'Export').click()
  await expect(dialog(page)).toContainText('can’t be found at full size', slow)
  await capture(page, 'export-failed')
  await page.evaluate(() => screens.show({ name: 'none' }))
  await page.evaluate(() => screens.show({ name: 'export', saves: false }))
  await choose(page, 'Share or proof')
  await button(page, 'Export').click()
  await expect(dialog(page)).toContainText('Your last change couldn’t be saved')
})

test('a book without cover measurements exports its pages', async ({ desk }) => {
  test.setTimeout(240_000)
  const { page, documents } = desk
  await desk.open({ name: 'export' }, { spec: estimated })
  await expect(page.getByText('The cover will be left out')).toBeVisible({ timeout: 30_000 })
  await capture(page, 'export-no-cover')
  await button(page, 'Export').click()
  await expect(dialog(page)).toContainText('The cover was left out.', slow)
  await capture(page, 'export-done-no-cover')
  expect(readdirSync(exportsIn(documents)).toSorted()).toEqual(['order-notes.txt', 'pages.pdf'])
})

test('the summary never promises a cover that cannot be made', async ({ desk }) => {
  const { page } = desk
  const generic = { ...estimated, profile: { ...estimated.profile, id: 'generic' } }
  await desk.open({ name: 'export' }, { spec: generic })
  const summary = page.getByText('and order-notes.txt, without the cover.')
  await expect(summary).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('The cover will be left out')).toBeVisible()
  await choose(page, 'Open in Illustrator')
  await expect(page.getByText('The cover will be left out')).toBeVisible()
  await choose(page, 'Share or proof')
  await expect(page.getByText('The cover will be left out')).toHaveCount(0)
})

test('the main process refuses what the window should never send', async ({ desk }) => {
  const { page } = desk
  const id = await desk.open({ name: 'none' })
  const start = (sessionId: string, choices: unknown) =>
    page.evaluate(
      ([session, sent]) =>
        window.exporting.start(session, sent as never).then(
          ({ kind }): ExportReply['kind'] | 'refused' => kind,
          () => 'refused' as const,
        ),
      [sessionId, choices] as const,
    )
  const pictures = { kind: 'pictures', range: null, spreads: false, format: 'jpg', density: 150 }
  for (const [session, choices] of [
    ['another-session', { kind: 'copy' }],
    [id, { kind: 'epub' }],
    [id, { ...pictures, density: 9000 }],
    [id, { ...pictures, format: '../x' }],
    [id, { ...pictures, range: { from: 3, to: 2 } }],
    [id, { ...pictures, range: { from: 1, to: 21 } }],
    [id, { kind: 'print' }],
    [id, { kind: 'print', cover: true, folder: '/' }],
  ] as const) {
    expect(await start(session, choices)).toBe('refused')
  }
})

async function stubPrinter({ app }: Desk, answer: [boolean, string]) {
  await app.evaluate(({ app: running }, reply) => {
    const printed: unknown[] = []
    Object.assign(globalThis, { printed })
    running.on('web-contents-created', (_event, contents) => {
      contents.print = (options, finish) => {
        void contents
          .executeJavaScript('[...document.images].map((image) => image.naturalWidth)')
          .then((widths) => {
            printed.push({ options, widths })
            finish?.(...reply)
          })
      }
    })
  }, answer)
}
const printedBy = ({ app }: Desk) =>
  app.evaluate(
    () => (globalThis as unknown as { printed: { options: object; widths: number[] }[] }).printed,
  )

test('pages go to the print window in each layout', async ({ desk }) => {
  test.setTimeout(240_000)
  const { app, page } = desk
  await stubPrinter(desk, [true, ''])
  await desk.open({ name: 'home' })
  await capture(page, 'print-at-home')
  await page.getByLabel('Pages', { exact: true }).selectOption('some')
  await page.getByLabel('To page').fill('4')
  await button(page, 'Print').click()
  await expect(page.getByText('The pages were sent to your printer.')).toBeVisible(slow)
  await capture(page, 'print-at-home-done')
  for (const layout of ['Two pages per sheet', 'Booklet']) {
    await choose(page, layout)
    if (layout === 'Booklet') await capture(page, 'print-at-home-booklet')
    await button(page, 'Print').click()
    await expect(page.getByRole('progressbar')).toBeVisible()
    await expect(page.getByText('The pages were sent to your printer.')).toBeVisible(slow)
  }
  const printed = await printedBy(desk)
  expect(printed.map(({ widths }) => widths.length)).toEqual([4, 2, 2])
  expect(printed.flatMap(({ widths }) => widths).every((width) => width > 500)).toBe(true)
  expect(printed[2]?.options).toMatchObject({ landscape: true, duplexMode: 'shortEdge' })
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

test('closing the print window is not an error', async ({ desk }) => {
  const { page } = desk
  await stubPrinter(desk, [false, 'Print job canceled'])
  await desk.open({ name: 'home' })
  await page.getByLabel('Pages', { exact: true }).selectOption('some')
  await page.getByLabel('To page').fill('1')
  await button(page, 'Print').click()
  await expect(page.getByText('Printing was cancelled.')).toBeVisible(slow)
})
