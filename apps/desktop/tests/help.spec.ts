import { writeFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { type Book, isBook } from '@photobook/core'
import photos from '../sample/photos.json' with { type: 'json' }
import { BookFile } from '../src/main/books/book-file.ts'
import { pages } from '../src/renderer/help/pages.ts'
import { helpText } from '../src/renderer/help/text.ts'
import {
  bookPath,
  capture,
  closeWindow,
  dropFiles,
  makeInWindow,
  newWindow,
  start,
  test,
} from './app.ts'
import { choose, openPageSettings } from './reach.ts'

const slow = { timeout: 30_000 }
const title = 'A year outside'

const openSample = ({ app, home }: Parameters<typeof makeInWindow>[0]) =>
  newWindow(app, () => home.getByRole('button', { name: 'Try the sample book' }).click())

function saved(info: Parameters<typeof bookPath>[0]): Book {
  const file = BookFile.open(bookPath(info, title), true)
  const { book } = file.read()
  file.close()
  if (!isBook(book)) throw new Error('The saved book is broken')
  return book
}

test('the sample book is finished and every photo in it has a free license', async ({
  started,
}, info) => {
  const page = await openSample(started)
  await expect(page).toHaveTitle(`${title} – Saved`)
  await page.getByRole('button', { name: helpText.end }).click()
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  const check = page.getByRole('complementary', { name: 'Book check' })
  await expect(check.getByRole('status')).not.toHaveText('Checking your book', slow)
  await expect(check.getByRole('status')).toHaveText('Every warning is accepted.')
  const book = saved(info)
  expect(book.pages).toHaveLength(24)
  expect(book.pages.filter(({ objects }) => !objects.length)).toEqual([])
  expect(Object.values(book.photos).map(({ name }) => name)).toEqual(
    expect.arrayContaining(photos.map(({ name }) => `${name}.jpg`)),
  )
  expect(Object.keys(book.photos)).toHaveLength(photos.length)
  for (const { license, source, author } of photos) {
    expect(['CC0 1.0', 'Public domain']).toContain(license)
    expect(source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
    expect(author).not.toBe('')
  }
  expect(Object.values(book.photos).every(({ sourcePath }) => sourcePath === null)).toBe(true)
  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  await page.getByRole('button', { name: 'Close the check' }).click()
  await page.waitForTimeout(500)
  await capture(page, 'sample-cover')
  await started.home
    .getByRole('button', { name: /^A year outside/ })
    .first()
    .waitFor()
})

const namesOn = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, a, input, select, summary, [role=tab]')]
      .flatMap((control) => [
        control.ariaLabel ?? '',
        control.querySelector('strong')?.textContent ?? '',
        (control as HTMLInputElement).labels?.[0]?.querySelector('span')?.textContent ?? '',
        (control as HTMLInputElement).labels?.[0]?.textContent ?? '',
        control.textContent,
      ])
      .map((name) => name.replace(/ \([^)]*\)$/, '').trim()),
  )

test('every button and menu named in Help is in the app', async ({ started }, info) => {
  test.setTimeout(180_000)
  const { app, home } = started
  const found = new Set<string>()
  const read = async (page: Page) => {
    for (const name of await namesOn(page)) found.add(name)
  }
  const readLinking = async (book: Page) => {
    await book.getByRole('button', { name: /^Next pages/ }).click()
    await book.keyboard.press('t')
    await book.keyboard.insertText('A long day by the water. '.repeat(200))
    await expect(book.getByText('This text is longer than its box.')).toBeVisible()
    await read(book)
    await book.getByRole('button', { name: 'Continue on the next page' }).click()
    await book.keyboard.press('Escape')
    await book
      .getByRole('list', { name: 'On this page' })
      .getByRole('button', { name: /^Text/ })
      .last()
      .focus()
    await read(book)
    await book.getByRole('button', { name: 'Start separate text here' }).click()
    await book.keyboard.press('t')
    await book.keyboard.insertText('Another day.')
    await book.keyboard.press('Escape')
    await book.keyboard.press('Control+a')
    await expect(book.getByRole('button', { name: 'Link boxes' })).toBeVisible()
    await read(book)
  }
  await expect(home.getByRole('button', { name: 'Try the sample book' })).toBeVisible()
  await read(home)
  await home.getByRole('link', { name: 'Settings' }).click()
  await read(home)
  await home.getByRole('button', { name: 'AI', exact: true }).click()
  await expect(home.getByRole('button', { name: 'Paste key' })).toBeVisible()
  await read(home)
  await home.getByRole('link', { name: 'Home' }).click()
  await home.getByRole('button', { name: 'New book' }).first().click()
  await read(home)
  await home.getByRole('button', { name: 'Back' }).click()
  const page = await openSample(started)
  await page.getByRole('button', { name: helpText.end }).click()
  await read(page)
  await page.getByRole('tab', { name: 'Text styles' }).click()
  await read(page)
  await page.getByRole('tab', { name: 'Photos' }).click()
  await page.getByRole('option').first().click()
  await read(page)
  const onPage = page.getByRole('list', { name: 'On this page' })
  await page.getByRole('button', { name: 'Pages 2 and 3', exact: true }).click()
  await onPage
    .getByRole('button', { name: /^Photo/ })
    .first()
    .focus()
  await read(page)
  await page.getByRole('button', { name: 'Enhance photo' }).click()
  await page.getByRole('button', { name: /^Crop/ }).click()
  await read(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  await read(page)
  await openPageSettings(page)
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  await read(page)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await read(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await page.getByRole('button', { name: 'Page 1', exact: true }).click()
  await page.keyboard.press('p')
  await expect(page.getByRole('button', { name: /^Keep it/ }).first()).toBeVisible(slow)
  await read(page)
  await page.getByRole('button', { name: 'Close the check' }).click()
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+e')
  await read(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()
  await expect(page.getByRole('button', { name: 'What next' })).toBeVisible(slow)
  await read(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await read(page)
  await page.keyboard.press('Escape')
  await choose(page, 'Other ways to add', 'Add from a phone')
  await read(page)
  await page.getByRole('button', { name: 'Show the code' }).click()
  await read(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const story = info.outputPath('story.txt')
  writeFileSync(story, 'Once upon a time.')
  await dropFiles(page, page.getByRole('application'), [story])
  await expect(page.getByRole('button', { name: 'Add to book' })).toBeVisible()
  await read(page)
  for (const kind of [/^Medium notebook/, /^Wall art/]) {
    await home.getByRole('button', { name: 'New book' }).first().click()
    await home.getByRole('radio', { name: kind }).check()
    await read(home)
    const other = await newWindow(app, () =>
      home.getByRole('button', { name: 'Create book' }).click(),
    )
    await expect(other.getByRole('application')).toBeVisible()
    await other.keyboard.press('Escape')
    await openPageSettings(other)
    await read(other)
    if (await other.getByRole('button', { name: /^Next pages/ }).isEnabled()) {
      await readLinking(other)
    }
    await other.keyboard.press('Control+e')
    await read(other)
  }
  const quoted = JSON.stringify(pages).matchAll(/\*([^*]+)\*/g)
  const names = [...new Set([...quoted].map(([, name]) => name))]
  expect(names.length).toBeGreaterThan(40)
  expect(names.filter((name) => !found.has(name!))).toEqual([])
  const tips = helpText.tips.map(({ button }) => button)
  expect(tips.filter((name) => !found.has(name))).toEqual([])
})

test('the tour shows once beside its buttons and comes back from Help', async ({
  started,
}, info) => {
  const page = await makeInWindow(started, 'Trip')
  const tour = page.getByRole('group', { name: helpText.tour })
  for (const [index, { button, words }] of helpText.tips.entries()) {
    await expect(tour).toContainText(words)
    const beside = page.getByRole('button', { name: button, exact: true })
    const target = button === 'Layouts' ? page.getByRole('tab', { name: button }) : beside.last()
    const [tip, near] = [await tour.boundingBox(), await target.boundingBox()]
    const gap = index ? tip!.y - near!.y - near!.height : near!.y - tip!.y - tip!.height
    expect(Math.abs(gap)).toBeLessThan(16)
    expect(tip!.x).toBeLessThan(near!.x + near!.width)
    expect(tip!.x + tip!.width).toBeGreaterThan(near!.x)
    await capture(page, `tour-${index + 1}`)
    await tour.getByRole('button').last().click()
  }
  await expect(tour).toHaveCount(0)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await capture(page, 'help-menu')
  await page.getByRole('menuitem', { name: helpText.showTour }).click()
  await expect(tour.getByRole('button', { name: helpText.end })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(tour).toHaveCount(0)
  await started.app.close()
  const again = await start(info)
  const next = await makeInWindow(again, 'Second')
  await expect(next.getByRole('button', { name: 'Export', exact: true })).toBeVisible()
  await expect(next.getByRole('group', { name: helpText.tour })).toHaveCount(0)
  await again.app.close()
})

test('the Help window has every page and works offline', async ({ started: { app, home } }) => {
  const help = await newWindow(app, () => home.getByRole('link', { name: 'Help' }).click())
  for (const { id, title: name } of pages) {
    await help.getByRole('button', { name, exact: true }).click()
    await expect(help.getByRole('heading', { name, level: 2 })).toBeVisible()
    await expect(help.getByRole('main')).not.toContainText('*')
    await capture(help, `help-${id}`)
  }
  await help.getByRole('button', { name: helpText.shortcuts }).click()
  await capture(help, 'help-keys')
  await home.evaluate(() => window.home.showHelp('crop'))
  await expect(help.getByRole('heading', { level: 2 })).toHaveText('Crop a photo')
  expect(app.windows()).toHaveLength(2)
})

test('no tour tip covers the card of an empty book', async ({ started: { app, home } }) => {
  for (const [width, height] of [
    [1280, 800],
    [1100, 700],
    [1920, 1040],
  ] as const) {
    await home.evaluate(() => window.settings.change({ tourDone: false }))
    const page = await makeInWindow({ app, home }, `Trip ${width}`)
    const frame = await app.browserWindow(page)
    await frame.evaluate((shown, size) => shown.setSize(...size), [width, height] as [
      number,
      number,
    ])
    await expect.poll(() => page.evaluate(() => outerWidth)).toBe(width)
    const tour = page.getByRole('group', { name: helpText.tour })
    for (const { words } of helpText.tips) {
      await expect(tour).toContainText(words)
      const tip = (await tour.boundingBox())!
      for (const part of await page.locator('.start-card > *').all()) {
        const box = (await part.boundingBox())!
        const across = Math.min(tip.x + tip.width, box.x + box.width) - Math.max(tip.x, box.x)
        const down = Math.min(tip.y + tip.height, box.y + box.height) - Math.max(tip.y, box.y)
        expect(Math.min(across, down), `${width}: ${words}`).toBeLessThanOrEqual(0)
      }
      await tour.getByRole('button').last().click()
    }
    await closeWindow(app, page)
  }
})
