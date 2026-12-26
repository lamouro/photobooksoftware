import { type ElectronApplication, expect, type Page, type TestInfo } from '@playwright/test'
import { type Book, isBook, photosOn } from '@photobook/core'
import { photoCount } from '@photobook/layouts'
import { BookFile } from '../src/main/books/book-file.ts'
import type { AiBridge } from '../src/shared/ai.ts'
import {
  answerDialogs,
  bookPath,
  capture,
  fitsWindow,
  makeInWindow,
  newWindow,
  start,
  type Started,
  test as base,
} from './app.ts'
import { shootHoliday } from './holiday.ts'

declare global {
  interface Window {
    ai: AiBridge
  }
}

type Service = {
  asked: { model: string; photos: number }[]
  failAfter: number
  delay: number
  declines: boolean
  declined: string
}

const madeUpKey = ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-')
const slow = { timeout: 60_000 }
const args = process.platform === 'linux' ? ['--password-store=basic'] : []

const test = base.extend({
  started: async ({ scale }, use, info) => {
    const started = await start(info, { scale, args })
    await standIn(started.app)
    await use(started)
    await started.app.close()
  },
})

async function standIn(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ session }) => {
    const service: Service = {
      asked: [],
      failAfter: Infinity,
      delay: 0,
      declines: false,
      declined: '',
    }
    Object.assign(globalThis, { service })
    session.defaultSession.protocol.handle('https', async (request) => {
      if (service.delay) await new Promise((done) => setTimeout(done, service.delay))
      if (service.asked.length >= service.failAfter) {
        const error = { type: 'billing_error', message: 'No credit' }
        return Response.json({ type: 'error', error }, { status: 402 })
      }
      const { model, messages } = JSON.parse(await request.text())
      const pictures: string[] = messages[0].content.flatMap(
        ({ source }: { source?: { data: string } }) => source?.data ?? [],
      )
      const photos = pictures.length
      if (service.declines) service.declined ||= pictures[0] ?? ''
      const isDeclined = pictures.includes(service.declined)
      const from = service.asked.reduce((sum, each) => sum + each.photos, 0)
      service.asked.push({ model, photos })
      const items = Array.from({ length: photos }, (_, index) => ({
        number: index + 1,
        score: ((from + index) * 37) % 101,
        reason: 'Warm light over the hills',
      }))
      return Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model,
        content: isDeclined ? [] : [{ type: 'text', text: JSON.stringify({ items }) }],
        stop_reason: isDeclined ? 'refusal' : 'end_turn',
        usage: { input_tokens: 8000, output_tokens: 400 },
      })
    })
  })
}

const asked = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { service: Service }).service.asked)
const plan = (app: ElectronApplication, values: Partial<Service>) =>
  app.evaluate((_electron, changes) => {
    Object.assign((globalThis as unknown as { service: Service }).service, changes)
  }, values)

async function addKey(app: ElectronApplication, page: Page): Promise<void> {
  await app.evaluate(({ clipboard }, key) => clipboard.writeText(key), madeUpKey)
  expect(await page.evaluate(() => window.ai.pasteKey())).toBe('stored')
}

function savedBook(info: TestInfo): Book {
  const file = BookFile.open(bookPath(info, 'Our summer'), true)
  const { book } = file.read()
  file.close()
  if (!isBook(book)) throw new Error('The saved book is broken')
  return book
}

async function openSort({ app, home }: Started, info: TestInfo, count: number) {
  const paths = await shootHoliday(info.outputPath('camera'), count)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /Sort my photos into pages/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  await answerDialogs(app, paths)
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  await expect(dialog.getByRole('button', { name: 'Sort into pages' })).toBeEnabled(slow)
  return { page, dialog }
}

const sorted = (page: Page) => expect(page.getByText(/^Sorted \d+ photos/)).toBeVisible(slow)
const isSaved = (page: Page) => expect(page).toHaveTitle('Our summer – Saved')
const countsIn = (book: Book) => book.pages.map((page) => photoCount(book, page))

test('the number chosen is kept, pages change with one click, and later pages sort again', async ({
  started,
}, info) => {
  const { page, dialog } = await openSort(started, info, 28)
  const numbers = dialog.getByRole('radiogroup', { name: 'Photos on each page' })
  await expect(numbers.getByRole('radio', { name: 'Mix' })).toBeChecked()
  const line = dialog.getByText(/about \d+ pages$/)
  await dialog.getByText('More choices').click()
  await dialog.getByLabel('Chapters').selectOption('None')
  const pagesNow = async () =>
    Number(/about (\d+) pages/.exec((await line.textContent()) ?? '')?.[1])
  await numbers.getByRole('radio', { name: '1', exact: true }).check()
  await expect.poll(pagesNow).toBeGreaterThan(26)
  await dialog.getByText('More choices').scrollIntoViewIfNeeded()
  await capture(page, 'sort-1-more')
  await numbers.getByRole('radio', { name: 'Mix' }).check()
  await dialog.getByRole('checkbox', { name: '3' }).check()
  await expect(dialog.getByRole('checkbox', { name: '4' })).toBeChecked()
  for (const name of ['1', '2', '4', '6']) await dialog.getByRole('checkbox', { name }).uncheck()
  await expect(dialog.getByRole('checkbox', { name: '3' })).toBeDisabled()
  await numbers.getByRole('radio', { name: '2', exact: true }).check()
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Sort into pages' }).click()
  await sorted(page)
  await isSaved(page)
  const first = savedBook(info)
  const { size } = photosOn(first)
  const full = Math.floor(size / 2)
  expect(countsIn(first).slice(1, full + 1)).toEqual(Array.from({ length: full }, () => 2))

  await page.getByRole('button', { name: 'Pages 6 and 7', exact: true }).click()
  const count = page.getByRole('group', { name: 'Photos on page 7' })
  await expect(count.getByRole('button', { name: '2 photos', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await capture(page, 'sort-2-photo-count')
  const press = (name: string) => count.getByRole('button', { name, exact: true }).click()
  const countIs = (amount: number) => expect.poll(() => countsIn(savedBook(info))[6]).toBe(amount)
  await press('1 photo')
  await countIs(1)
  expect(savedBook(info).pages[6]?.tray).toHaveLength(1)
  await press('4 photos')
  await countIs(4)
  const { layoutId } = savedBook(info).pages[6]!
  await press('Try another arrangement')
  await expect.poll(() => savedBook(info).pages[6]?.layoutId).not.toBe(layoutId)
  await count.getByRole('button', { name: 'More photos on this page' }).click()
  await page.getByRole('menuitem', { name: '9 photos' }).click()
  await countIs(9)
  for (let step = 0; step < 4; step += 1) {
    await page.getByRole('button', { name: /^Undo/ }).click()
  }
  await countIs(2)
  expect(savedBook(info).pages).toEqual(first.pages)

  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await dialog.getByRole('radio', { name: /^Sort again after page 7/ }).check()
  await numbers.getByRole('radio', { name: '4', exact: true }).check()
  await capture(page, 'sort-3-again')
  await dialog.getByRole('button', { name: 'Sort into pages' }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => countsIn(savedBook(info))[7]).toBe(4)
  const again = savedBook(info)
  expect(again.pages.slice(0, 7)).toEqual(first.pages.slice(0, 7))
  expect(photosOn(again)).toEqual(photosOn(first))
  const missing = 28 - photosOn(again).size
  const said = (await page.getByText(/^Sorted \d+ photos? into/).textContent()) ?? ''
  expect(Number(/(\d+) photos? left out/.exec(said)?.[1] ?? 0)).toBe(missing)
})

test('the best are picked on this PC, with reasons, and a click moves a photo', async ({
  started,
}, info) => {
  const { page, dialog } = await openSort(started, info, 24)
  await dialog.getByRole('radio', { name: /^Pick the best on this PC/ }).check()
  await dialog.getByLabel('How many to keep').fill('10')
  await expect(dialog.getByText(/^10 photos, .*about \d+ pages$/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Pick the best' }).click()
  const picks = page.getByRole('dialog', { name: 'Best photos' })
  const picked = picks.getByRole('region', { name: /^Picked/ }).getByRole('button')
  const left = picks.getByRole('region', { name: /^Left out/ }).getByRole('button')
  await expect(picked).toHaveCount(10)
  await expect(left).toHaveCount(14)
  await page.waitForTimeout(500)
  await capture(page, 'sort-4-picks')
  const name = (await left.first().getAttribute('aria-label'))?.replace('Pick ', '') ?? ''
  await left.first().click()
  await expect(picked).toHaveCount(11)
  await expect(picked.first()).toHaveAccessibleDescription('You moved it here')
  await picked.nth(3).click()
  await expect(left).toHaveCount(14)
  await expect(picks.getByText(/^10 photos/)).toBeVisible()
  expect(await fitsWindow(page)).toBe(true)
  await picks.getByRole('button', { name: 'Sort into pages' }).click()
  await sorted(page)
  await isSaved(page)
  const book = savedBook(info)
  expect(photosOn(book).size).toBe(10)
  expect([...photosOn(book)].map((id) => book.photos[id]?.name)).toContain(name)
  expect(await asked(started.app)).toEqual([])
})

test('with no key there is one link, and a key makes Haiku pick; a second sort sends nothing', async ({
  started,
}, info) => {
  const { app } = started
  const { page, dialog } = await openSort(started, info, 24)
  await dialog.getByRole('radio', { name: /^Pick the best with Claude Haiku/ }).check()
  await expect(dialog.getByRole('button', { name: 'Add a key' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Pick the best' })).toBeDisabled()
  await capture(page, 'sort-5-no-key')
  await addKey(app, page)
  await expect(dialog.getByRole('button', { name: 'Add a key' })).toHaveCount(0)
  await expect(
    dialog.getByText(/^\d+ photos, less than \$0\.01, sent to Anthropic\.$/),
  ).toBeVisible(slow)
  await capture(page, 'sort-6-haiku')
  await plan(app, { delay: 700 })
  await dialog.getByRole('button', { name: 'Pick the best' }).click()
  const consent = page.getByRole('dialog', { name: 'Send this to Anthropic?' })
  await expect(consent.getByText('made smaller (1024 pixels at most)')).toBeVisible()
  await expect(consent.getByText('30 days')).toHaveCount(0)
  await capture(page, 'sort-7-consent')
  expect(await asked(app)).toEqual([])
  await consent.getByRole('button', { name: 'Send' }).click()
  const picks = page.getByRole('dialog', { name: 'Best photos' })
  await expect(picks.getByRole('button', { name: 'Stop after this batch' })).toBeVisible()
  await capture(page, 'sort-8-running')
  const picked = picks.getByRole('region', { name: /^Picked/ }).getByRole('button')
  await expect(picked.first()).toHaveAccessibleDescription('Warm light over the hills', slow)
  await page.waitForTimeout(500)
  await capture(page, 'sort-9-haiku-picks')
  const sent = await asked(app)
  expect(new Set(sent.map(({ model }) => model))).toEqual(new Set(['claude-haiku-5-5']))
  await isSaved(page)
  const scored = Object.values(savedBook(info).photos).filter(({ aiScore }) => aiScore)
  expect(scored).toHaveLength(sent.reduce((sum, { photos }) => sum + photos, 0))
  await picks.getByRole('button', { name: 'Sort into pages' }).click()
  await sorted(page)
  await isSaved(page)
  const { size } = photosOn(savedBook(info))

  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect.poll(() => photosOn(savedBook(info)).size).toBe(0)
  expect(Object.values(savedBook(info).photos).filter(({ aiScore }) => aiScore)).toEqual(scored)
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await dialog.getByRole('radio', { name: /^Pick the best with Claude Haiku/ }).check()
  await expect(
    dialog.getByText('Every photo was already looked at. Nothing is sent.'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Pick the best' }).click()
  await picks.getByRole('button', { name: 'Sort into pages' }).click()
  await isSaved(page)
  await expect.poll(() => photosOn(savedBook(info)).size).toBe(size)
  expect(await asked(app)).toHaveLength(sent.length)
  expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain(
    madeUpKey.slice(0, 16),
  )
})

test('a run above one dollar asks again, and one that breaks halfway keeps its scores and still sorts', async ({
  started,
}, info) => {
  const { app } = started
  const { page, dialog } = await openSort(started, info, 24)
  await addKey(app, page)
  await page.evaluate(() => window.ai.change({ hasAgreed: true, model: 'claude-opus-5-6' }))
  await plan(app, { failAfter: 1 })
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('ai:estimate')
    ipcMain.handle('ai:estimate', () => ({ photos: 24, saved: 0, cost: 1.2 }))
  })
  await dialog.getByRole('radio', { name: /^Pick the best with Claude Haiku/ }).check()
  await dialog.getByRole('button', { name: 'Pick the best' }).click()
  const costly = page.getByRole('dialog', { name: 'Spend about $1.20?' })
  await expect(costly).toBeVisible()
  expect(await asked(app)).toEqual([])
  await costly.getByRole('button', { name: 'Spend it' }).click()
  const picks = page.getByRole('dialog', { name: 'Best photos' })
  await expect(picks.getByText(/There is no credit left.*judged by this PC/)).toBeVisible(slow)
  await page.waitForTimeout(500)
  await capture(page, 'sort-10-broken')
  await isSaved(page)
  const scored = Object.values(savedBook(info).photos).filter(({ aiScore }) => aiScore)
  expect(scored).toHaveLength(8)
  await picks.getByRole('button', { name: 'Sort into pages' }).click()
  await sorted(page)
  await isSaved(page)
  expect(photosOn(savedBook(info)).size).toBeGreaterThan(8)
})

async function openWithPhotos(started: Started, info: TestInfo): Promise<Page> {
  const page = await makeInWindow(started, 'Our summer')
  await answerDialogs(started.app, await shootHoliday(info.outputPath('camera'), 16))
  await page.getByRole('button', { name: 'Add photos' }).first().click()
  await expect(page.getByText('16 added')).toBeVisible(slow)
  return page
}

test('only photos chosen on purpose narrow the sort, and the dialog says which are used', async ({
  started,
}, info) => {
  const page = await openWithPhotos(started, info)
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  const open = async () => {
    await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Sort into pages' })).toBeEnabled(slow)
  }
  const photos = page.getByRole('option')
  await photos.first().click()
  await open()
  await expect(dialog.getByText(/^16 photos/)).toBeVisible()
  await expect(dialog.getByText('From all your photos')).toBeVisible()
  await capture(page, 'sort-11-all')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await photos.nth(2).click({ modifiers: ['Control'] })
  await photos.nth(4).click({ modifiers: ['Shift'] })
  await open()
  await expect(dialog.getByText(/^4 photos/)).toBeVisible()
  await expect(dialog.getByText('From the 4 photos you selected')).toBeVisible()
  await dialog.getByText('More choices').click()
  await dialog.getByLabel('Photos', { exact: true }).selectOption('Favorites')
  await expect(dialog.getByText('From your favorites')).toBeVisible()
})

test('the themes keep their height when More choices is open', async ({ started }, info) => {
  const page = await openWithPhotos(started, info)
  await page.getByRole('button', { name: 'Pages 2 and 3', exact: true }).click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  const height = () => dialog.locator('.draft-themes').evaluate(({ clientHeight }) => clientHeight)
  const before = await height()
  expect(before).toBeGreaterThan(100)
  await dialog.getByText('More choices').click()
  await expect(dialog.getByLabel('Order')).toBeVisible()
  expect(await height()).toBe(before)
  await capture(page, 'sort-12-more')
})

test('a photo that Claude declined is not sent again by the next sort', async ({
  started,
}, info) => {
  const { app } = started
  const { page, dialog } = await openSort(started, info, 24)
  await addKey(app, page)
  await page.evaluate(() => window.ai.change({ hasAgreed: true }))
  await plan(app, { declines: true })
  const sort = async () => {
    await dialog.getByRole('radio', { name: /^Pick the best with Claude Haiku/ }).check()
    await dialog.getByRole('button', { name: 'Pick the best' }).click()
    const picks = page.getByRole('dialog', { name: 'Best photos' })
    await expect(picks.getByRole('region', { name: /^Picked/ })).toBeVisible(slow)
    await picks.getByRole('button', { name: 'Sort into pages' }).click()
    await sorted(page)
    await isSaved(page)
  }
  await sort()
  const { length } = await asked(app)
  const photos = Object.values(savedBook(info).photos)
  expect(photos.filter(({ aiTried }) => aiTried)).toHaveLength(1)
  expect(photos.filter(({ aiScore }) => aiScore).length).toBeGreaterThan(8)
  await page.getByRole('button', { name: /^Undo/ }).click()
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await sort()
  expect(await asked(app)).toHaveLength(length)
})
