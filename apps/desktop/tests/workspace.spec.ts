import { expect, type Locator, type Page } from '@playwright/test'
import {
  answerDialogs,
  capture,
  dropFiles,
  fitsWindow,
  makeInWindow,
  shoot,
  type Started,
  test,
} from './app.ts'
import { dragSlowly, togglePrecise } from './reach.ts'

const bookIn = async (page: Page) => (await page.evaluate(() => window.books.current()))!.book
const canvas = (page: Page) => page.getByRole('application')
const pagesIn = (page: Page) => page.getByRole('navigation', { name: 'Pages' })
const thumbnail = (page: Page, name: string) => pagesIn(page).getByRole('button', { name })
const current = (page: Page) => pagesIn(page).locator('[aria-current]')
const photosIn = (page: Page) => page.getByRole('listbox').getByRole('option')
const undo = (page: Page) => page.getByRole('button', { name: 'Undo (Ctrl+Z)' })
const offer = 'Sort into pages'

const isSized = ([across, down]: number[]) =>
  Math.abs(innerWidth - across!) <= 1 && Math.abs(innerHeight - down!) <= 1

async function resize({ app }: Started, page: Page, width: number, height: number) {
  const window = await app.browserWindow(page)
  await window.evaluate((shown, size) => shown.setContentSize(...size), [width, height] as const)
  await expect.poll(() => page.evaluate(isSized, [width, height])).toBe(true)
}

async function openWithPhotos(started: Started, folder: string, count: number) {
  const page = await makeInWindow(started, 'Trip')
  await page.getByRole('button', { name: 'End the tour' }).click()
  await answerDialogs(started.app, await shoot(folder, count))
  await page.getByRole('button', { name: 'Add photos', exact: true }).last().click()
  await expect(photosIn(page)).toHaveCount(count)
  await page.getByRole('button', { name: 'Not now' }).click()
  return page
}

const bars = {
  '.top-bar': 1,
  '.shelf-tabs': 1,
  '.shelf-lead': 2,
  '.page-tools': 1,
  '.strip-head': 1,
  '.strip-foot': 1,
  '.status-bar': 1,
}

const misplaced = (page: Page) =>
  page.evaluate((rows) => {
    const problems: string[] = []
    for (const [selector, most] of Object.entries(rows)) {
      const bar = document.querySelector(selector)
      if (!bar) {
        problems.push(`${selector} is missing`)
        continue
      }
      const box = bar.getBoundingClientRect()
      const items = [...bar.querySelectorAll('button, h1, output, input, [role=tab]')]
        .map((item) => ({ item, at: item.getBoundingClientRect() }))
        .filter(({ item, at }) => at.width && !item.closest('[popover]'))
      const lines = new Set(items.map(({ at }) => Math.round((at.top + at.height / 2) / 8)))
      if (lines.size > most) problems.push(`${selector} has ${lines.size} lines`)
      if (bar.scrollWidth > bar.clientWidth + 1) problems.push(`${selector} is too wide`)
      for (const [index, { item, at }] of items.entries()) {
        const name = `${selector} ${item.getAttribute('aria-label') ?? item.textContent}`
        const isIn =
          at.left >= box.left - 1 &&
          at.right <= box.right + 1 &&
          at.top >= box.top - 1 &&
          at.bottom <= box.bottom + 1
        if (!isIn) problems.push(`${name} sticks out`)
        if (item.tagName === 'BUTTON' && item.scrollWidth > item.clientWidth + 1)
          problems.push(`${name} is cut off`)
        const text = document.createRange()
        text.selectNodeContents(item)
        const tops = [...text.getClientRects()].map(({ top }) => top)
        if (Math.max(...tops) - Math.min(...tops) > 12) problems.push(`${name} wraps`)
        const isUnder = items
          .slice(index + 1)
          .some(
            ({ item: other, at: next }) =>
              !item.contains(other) &&
              next.left < at.right - 1 &&
              next.right > at.left + 1 &&
              next.top < at.bottom - 1 &&
              next.bottom > at.top + 1,
          )
        if (isUnder) problems.push(`${name} is overlapped`)
      }
    }
    return problems
  }, bars)

for (const scale of [1, 2]) {
  test.describe(`at ${scale * 100}%`, () => {
    test.use({ scale })

    test('WRK-1: the page gets most of the window and the frame stays on one line', async ({
      started,
    }, info) => {
      const page = await openWithPhotos(started, info.outputPath('camera'), 6)
      await resize(started, page, 1280, 800)
      const { width, height } = (await canvas(page).boundingBox())!
      expect((width * height) / (1280 * 800)).toBeGreaterThanOrEqual(0.6)
      expect(await misplaced(page)).toEqual([])
      await capture(page, 'workspace')

      await resize(started, page, 1100, 700)
      expect(await misplaced(page)).toEqual([])
      expect(await fitsWindow(page)).toBe(true)
      await photosIn(page).first().click()
      await expect(page.locator('.photo-actions')).toBeVisible()
      await expect(page.locator('.settings-panel')).toBeVisible()
      expect(await misplaced(page)).toEqual([])
      expect(await fitsWindow(page)).toBe(true)
      await capture(page, 'workspace-smallest')
    })
  })
}

test('WRK-2: everything in the strip is clicked or dragged onto a page', async ({
  started,
}, info) => {
  const page = await openWithPhotos(started, info.outputPath('camera'), 4)
  await pagesIn(page).getByRole('button', { name: 'Pages 2 and 3' }).click()
  const looks = async () => {
    const { pages, theme, stories } = await bookIn(page)
    return JSON.stringify({ pages, theme, stories })
  }
  const box = (await canvas(page).boundingBox())!
  const right = { x: box.width * 0.62, y: box.height / 2 }
  const start = await looks()
  const isOneStep = async (work: () => Promise<void>) => {
    await work()
    await expect.poll(looks).not.toBe(start)
    await undo(page).click()
    await expect.poll(looks).toBe(start)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  }
  const bothWays = async (tab: string, card: Locator) => {
    await page.getByRole('tab', { name: tab }).click()
    await isOneStep(() => card.click())
    await isOneStep(async () => {
      await card.dragTo(canvas(page), { targetPosition: right })
      if (tab === 'Layouts') {
        await expect.poll(async () => (await bookIn(page)).pages[2]!.layoutId).toBeTruthy()
        expect((await bookIn(page)).pages[1]!.layoutId).toBeFalsy()
      }
    })
  }
  await bothWays('Photos', photosIn(page).nth(1))
  await bothWays(
    'Layouts',
    page.getByRole('region', { name: '1 photo' }).getByRole('button').first(),
  )
  await bothWays('Themes', page.getByRole('radio', { name: 'Orchard' }))
  await bothWays('Backgrounds', page.getByRole('button', { name: 'Dots', exact: true }))
  await bothWays('Text styles', page.getByRole('button', { name: /^Heading/ }))
})

test('WRK-3: thumbnails show their pages, stay in view and are dragged to move', async ({
  started,
}) => {
  const page = await makeInWindow(started, 'Trip')
  await page.getByRole('button', { name: 'End the tour' }).click()
  await pagesIn(page).getByRole('button', { name: 'Pages 4 and 5' }).click()
  await expect(current(page)).toHaveAccessibleName('Pages 4 and 5')
  await expect(page.locator('.status-bar')).toContainText('Pages 4 and 5')
  const cover = page.getByRole('button', { name: 'Cover', exact: true })
  await cover.click()
  await expect(cover).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.status-bar')).toContainText('Cover')
  await page.getByRole('button', { name: 'Pages', exact: true }).click()
  await expect(cover).not.toHaveAttribute('aria-current')

  const count = await pagesIn(page).getByRole('button').count()
  for (let step = 0; step < count; step += 1) {
    await page.keyboard.press('PageDown')
    await expect(current(page)).toBeInViewport({ ratio: 0.99 })
  }
  await expect(current(page)).toHaveAccessibleName(/^Page \d+$/)

  await pagesIn(page).evaluate((column) => column.scrollTo(0, 0))
  const { pages } = await bookIn(page)
  await dragSlowly(thumbnail(page, 'Pages 2 and 3'), thumbnail(page, 'Pages 6 and 7'), {
    x: 20,
    y: 70,
  })
  await expect.poll(async () => (await bookIn(page)).pages[5]!.id).toBe(pages[1]!.id)
  await page.getByRole('button', { name: 'Change pages' }).click()
  for (const name of ['Move earlier', 'Move later', 'Duplicate', 'Delete'])
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible()
})

test('WRK-4: used photos carry their count, and three filters are one click apart', async ({
  started,
}, info) => {
  const page = await openWithPhotos(started, info.outputPath('camera'), 6)
  const photos = photosIn(page)
  await photos.first().click()
  await expect(photos.first().getByTitle(/^Used 1 time\./)).toHaveText('1')
  await photos.first().dragTo(canvas(page), { targetPosition: { x: 40, y: 40 } })
  await expect(photos.first().getByTitle(/^Used 2 times\./)).toHaveText('2')
  const show = (name: string) => page.getByRole('button', { name, exact: true })
  await show('Not used').click()
  await expect(photos).toHaveCount(5)
  await show('Best').click()
  await expect(photos).toHaveCount(2)
  await expect(show('Not used')).toHaveAttribute('aria-pressed', 'false')
  await show('All').click()
  await expect(photos).toHaveCount(6)
})

test('WRK-5 and WRK-6: an empty book asks for photos, then offers to sort them once', async ({
  started,
}, info) => {
  const { app } = started
  const page = await makeInWindow(started, 'Trip')
  const tip = page.getByRole('group', { name: 'Tour' })
  await expect(tip).toBeVisible()
  expect(await tip.evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0)
  await page.getByRole('button', { name: 'End the tour' }).click()
  const middle = page.getByRole('main')
  await expect(middle.getByRole('button', { name: 'Add photos', exact: true })).toBeVisible()
  await expect(middle.getByRole('button', { name: 'Add from Google Photos' })).toBeVisible()
  await expect(middle.getByText(/anywhere/)).toBeVisible()
  await expect(page.locator('.button-primary')).toHaveText(['Add photos'])
  await capture(page, 'workspace-empty')

  const paths = await shoot(info.outputPath('camera'), 5)
  await answerDialogs(app, paths.slice(0, 3))
  await middle.getByRole('button', { name: 'Add photos', exact: true }).click()
  const sort = page.getByRole('button', { name: offer })
  await expect(sort).toBeVisible()
  await expect(middle.getByRole('button', { name: 'Add from Google Photos' })).toHaveCount(0)
  await capture(page, 'workspace-offer')
  expect((await bookIn(page)).pages.every(({ objects }) => !objects.length)).toBe(true)
  await sort.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(sort).toHaveCount(0)

  await answerDialogs(app, paths)
  await page.getByRole('button', { name: 'Add photos', exact: true }).click()
  await expect(photosIn(page)).toHaveCount(5)
  await expect(sort).toHaveCount(0)
  expect((await bookIn(page)).pages.every(({ objects }) => !objects.length)).toBe(true)
})

test('WRK-6: more photos than a page holds wait for sorting when dropped on an empty book', async ({
  started,
}, info) => {
  const page = await makeInWindow(started, 'Trip')
  await page.getByRole('button', { name: 'End the tour' }).click()
  const paths = await shoot(info.outputPath('camera'), 8)
  const drop = (count: number) => dropFiles(page, canvas(page), paths.slice(0, count))
  const placed = async () =>
    (await bookIn(page)).pages.reduce((sum, { objects }) => sum + objects.length, 0)
  const sort = page.getByRole('button', { name: offer })
  await drop(7)
  await expect(page.getByText('7 added')).toBeVisible()
  await expect(sort).toBeVisible()
  await expect(photosIn(page)).toHaveCount(7)
  expect(await placed()).toBe(0)

  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(sort).toHaveCount(0)
  await drop(8)
  await expect(photosIn(page)).toHaveCount(8)
  await expect(sort).toBeVisible()
  expect(await placed()).toBe(0)

  await drop(6)
  await expect.poll(placed).toBe(6)
  await expect(sort).toHaveCount(0)
  await drop(7)
  await expect.poll(placed).toBe(13)
})

async function startDrag(card: Locator) {
  return card.evaluate((element) => {
    const dataTransfer = new DataTransfer()
    for (const type of ['dragstart', 'dragend'])
      element.dispatchEvent(new DragEvent(type, { bubbles: true, dataTransfer }))
    return dataTransfer.types.map((type) => [type, dataTransfer.getData(type)] as const)
  })
}

const dropData = (target: Locator, data: (readonly [string, string])[]) =>
  target.evaluate((element, given) => {
    const dataTransfer = new DataTransfer()
    for (const [type, value] of given) dataTransfer.setData(type, value)
    const { left, bottom } = element.getBoundingClientRect()
    const place = { clientX: left + 5, clientY: bottom - 5 }
    return ['dragover', 'drop'].map((type) =>
      element.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, ...place }),
      ),
    )
  }, data)

async function openDots(page: Page) {
  await page.getByRole('tab', { name: 'Backgrounds' }).click()
  return page.getByRole('button', { name: 'Dots', exact: true })
}

test('what is dragged from another book changes nothing in this one', async ({ started }) => {
  const other = await makeInWindow(started, 'Other')
  const mine = await makeInWindow(started, 'Mine')
  const refused = [true, true]
  const taken = [false, false]
  const [foreignDots, ownDots] = [await openDots(other), await openDots(mine)]
  const before = await bookIn(mine)
  const foreignPages = await startDrag(thumbnail(other, 'Pages 2 and 3'))
  const foreignUse = await startDrag(foreignDots)
  await startDrag(ownDots)
  expect(await dropData(thumbnail(mine, 'Pages 6 and 7'), foreignPages)).toEqual(refused)
  expect(await dropData(canvas(mine), foreignUse)).toEqual(refused)
  await expect(undo(mine)).toBeDisabled()
  expect(await bookIn(mine)).toEqual(before)

  const ownPages = await startDrag(thumbnail(mine, 'Pages 2 and 3'))
  expect(await dropData(thumbnail(mine, 'Pages 6 and 7'), ownPages)).toEqual(taken)
  await expect.poll(async () => (await bookIn(mine)).pages[5]!.id).toBe(before.pages[1]!.id)
})

test('WRK-7: simple mode has few tools, and Precise brings the rest', async ({ started }, info) => {
  const page = await openWithPhotos(started, info.outputPath('camera'), 1)
  await photosIn(page).first().click()
  const tools = page.getByRole('region', { name: 'Page tools' })
  const buttons = tools.locator('button:visible')
  const numbers = tools
    .getByRole('group', { name: /^Photos on/ })
    .locator('button:not(.icon-button)')
  expect((await buttons.count()) - (await numbers.count())).toBeLessThanOrEqual(9)
  const exact = [
    page.getByLabel('X', { exact: true }),
    page.getByRole('heading', { name: 'Layers' }),
  ]
  const { x, y } = (await canvas(page).boundingBox())!
  const rulers = async () =>
    (await page.screenshot({ clip: { x, y, width: 16, height: 300 } })).toString('base64')
  const plain = await rulers()
  const guides = (checked: boolean) =>
    page.getByRole('menuitemcheckbox', { name: /^Guides/, checked })
  const view = page.getByRole('button', { name: 'View', exact: true })
  for (const item of exact) await expect(item).toHaveCount(0)
  await view.click()
  await expect(guides(false)).toBeVisible()
  await view.click()
  await togglePrecise(page)
  for (const item of exact) await expect(item).toBeVisible()
  await expect.poll(rulers).not.toBe(plain)
  await view.click()
  await expect(guides(true)).toBeVisible()
  await view.click()
  await togglePrecise(page)
  for (const item of exact) await expect(item).toHaveCount(0)
  await expect.poll(rulers).toBe(plain)
})
