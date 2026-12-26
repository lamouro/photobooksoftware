import { expect, type Page as Window } from '@playwright/test'
import { photosOn } from '@photobook/core'
import type { Book } from '@photobook/core'
import { BookFile } from '../src/main/books/book-file.ts'
import { answerDialogs, bookPath, capture, newWindow, test } from './app.ts'
import { shootHoliday } from './holiday.ts'
import { dragSlowly, toggleFlyout, openPageSettings } from './reach.ts'

const readBook = (path: string): Book => {
  const file = BookFile.open(path, true)
  const book = file.read().book as Book
  file.close()
  return book
}

test('the panels change a drafted book', async ({ started }, info) => {
  test.setTimeout(180_000)
  const { app, home } = started
  const paths = await shootHoliday(info.outputPath('camera'), 40)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our summer')
  await home.getByRole('radio', { name: /Sort my photos into pages/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await answerDialogs(app, paths)
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  const start = dialog.getByRole('button', { name: 'Sort into pages' })
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await dialog.getByRole('radio', { name: 'Orchard' }).check()
  const numbers = dialog.getByRole('radiogroup', { name: 'Photos on each page' })
  await numbers.getByRole('radio', { name: '2', exact: true }).check()
  await start.click()
  await page.getByText(/^Sorted \d+ photos/).waitFor()
  await page.getByRole('button', { name: 'Got it' }).click()

  const book = async () => {
    await expect(page).toHaveTitle('Our summer – Saved')
    return readBook(bookPath(info, 'Our summer'))
  }
  const change = async (work: (window: Window) => Promise<void>) => {
    await work(page)
    await page.waitForTimeout(400)
    return book()
  }
  const picture = async (name: string) => {
    await page.mouse.move(640, 380)
    await page.waitForTimeout(700)
    await capture(page, `panels-${name}`)
  }
  const drafted = await book()
  const strip = page.getByRole('navigation', { name: 'Pages' })

  await test.step('layouts', async () => {
    await strip.getByRole('button', { name: 'Pages 6 and 7' }).click()
    await page.getByRole('tab', { name: 'Layouts' }).click()
    await picture('layouts')
    const applied = await change((window) =>
      window.getByRole('region', { name: '1 photo' }).getByRole('button').first().click(),
    )
    await picture('tray')
    const tray = page.getByRole('region', { name: 'Photos that didn’t fit' })
    const held = applied.pages.flatMap(({ tray: waiting }) => waiting ?? [])
    expect(held.length).toBeGreaterThan(0)
    expect(new Set([...photosOn(applied), ...held])).toEqual(photosOn(drafted))
    await expect(tray.getByRole('listitem')).toHaveCount(held.length)
    await page.getByLabel('Layouts for').selectOption('Both pages')
    await picture('spread-layouts')
    await page.getByLabel('Layouts for').selectOption('Page 6')
    await toggleFlyout(page, 'Spacing')
    const spaced = await change((window) => window.getByLabel('Margin', { exact: true }).fill('72'))
    await page.keyboard.press('Escape')
    expect(spaced.pages[5]?.spacing?.margin).toBe(72)
    await page.getByRole('button', { name: 'Save this page as a layout' }).click()
    await page.getByRole('dialog').getByLabel('Name').fill('Wide edges')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    const own = page.getByRole('region', { name: 'My layouts' })
    await own.getByRole('button', { name: 'Mark as a favorite' }).click()
    await own.scrollIntoViewIfNeeded()
    await picture('own-layouts')
    await page.getByLabel('Layouts for').selectOption('Page 7')
    const used = await change((window) =>
      window.getByRole('button', { name: 'Wide edges', exact: true }).click(),
    )
    expect(used.layouts?.map(({ name }) => name)).toEqual(['Wide edges'])
    expect(used.pages[6]?.layoutId).toBe(used.layouts?.[0]?.id)
  })

  await test.step('themes', async () => {
    await page.getByRole('tab', { name: 'Themes' }).click()
    await picture('themes')
    const dark = await change((window) =>
      window.getByRole('radio', { name: 'Night Drive' }).check(),
    )
    expect(dark.theme?.name).toBe('Night Drive')
    await picture('night-drive')
    await toggleFlyout(page, 'Colors')
    const recolored = await change((window) =>
      window.getByRole('button', { name: 'Colors of Coastline' }).click(),
    )
    expect(recolored.theme?.colors).not.toEqual(dark.theme?.colors)
    await picture('recolored')
  })

  await test.step('backgrounds', async () => {
    await page.getByRole('tab', { name: 'Backgrounds' }).click()
    await page.getByLabel('Change', { exact: true }).selectOption('Both pages')
    const dotted = await change((window) =>
      window.getByRole('button', { name: 'Dots', exact: true }).click(),
    )
    expect(dotted.pages[5]?.background?.kind).toBe('pattern')
    await picture('backgrounds')
    const photo = await change((window) =>
      window
        .getByRole('region', { name: 'Photo', exact: true })
        .getByRole('button')
        .first()
        .click(),
    )
    expect(photo.pages[6]?.background?.kind).toBe('photo')
    await toggleFlyout(page, 'Photo options')
    await change((window) => window.getByLabel('Fade').fill('0.6'))
    await picture('photo-background')
  })

  await test.step('pages', async () => {
    const before = await book()
    const menu = async (name: string) => {
      await page.getByRole('button', { name: 'Change pages' }).click()
      await page.getByRole('menuitem', { name, exact: true }).click()
    }
    await openPageSettings(page)
    await page.getByRole('switch', { name: 'Show page numbers' }).check()
    await page.getByLabel('Shows').selectOption('Chapter name')
    await page.getByRole('switch', { name: 'Lock page 6' }).check()
    await page.getByRole('textbox', { name: /^Note for page/ }).fill('Ask for the other photo')
    await picture('pages')
    const added = await change(() => menu('Add pages after'))
    expect(added.pages).toHaveLength(before.pages.length + 2)
    await page.getByRole('button', { name: /^Make page \d+ the contents page/ }).click()
    await picture('contents')
    await dragSlowly(
      strip.getByRole('button', { name: 'Pages 6 and 7' }),
      strip.getByRole('button', { name: 'Pages 2 and 3' }),
      { x: 4, y: 4 },
    )
    const moved = await change(() => Promise.resolve())
    expect(moved.pages[1]?.id).toBe(before.pages[5]?.id)
    await strip.getByRole('button', { name: 'Pages 8 and 9' }).click()
    const removed = await change(() => menu('Delete'))
    expect(removed.pages).toHaveLength(before.pages.length)
    await change(() => menu('Delete'))
    if (before.pages.length === 20) {
      await expect(page.getByText('A book needs at least 20 pages.')).toBeVisible()
    }
  })

  await test.step('size', async () => {
    await page.getByRole('button', { name: 'Change size or paper' }).click()
    const resize = page.getByRole('dialog', { name: 'Change size or paper' })
    await resize.getByLabel('Size').selectOption('10 × 8 in landscape')
    await expect(resize.getByRole('switch', { name: 'Do this on a copy' })).toBeChecked()
    await picture('resize')
    const copy = await newWindow(app, () =>
      resize.getByRole('button', { name: 'Change', exact: true }).click(),
    )
    await expect(copy).toHaveTitle('Our summer – Saved')
    expect(readBook(bookPath(info, 'Our summer (10 × 8 in landscape)')).spec.size).toBe('10x8')
    await copy
      .getByRole('navigation', { name: 'Pages' })
      .getByRole('button', { name: 'Pages 12 and 13' })
      .click()
    await copy.waitForTimeout(1500)
    await capture(copy, 'panels-landscape')
    await copy.close()
    expect((await book()).spec.size).toBe('8x10')
  })

  await test.step('cover', async () => {
    await page.getByRole('button', { name: 'Cover', exact: true }).click()
    await page.getByRole('tab', { name: 'Layouts' }).click()
    await picture('cover-softcover')
    const hard = await change(async (window) => {
      await window.getByLabel('Cover type').selectOption('Hardcover with dust jacket')
    })
    expect(hard.spec.cover).toBe('dustjacket')
    const spined = await change((window) =>
      window.getByRole('switch', { name: 'Text on the spine' }).check(),
    )
    expect(spined.cover.objects.some(({ name }) => name === 'Spine title')).toBe(true)
    await picture('cover-jacket')
    await change((window) => window.getByRole('switch', { name: 'Colored endpapers' }).check())
    await page.getByRole('img', { name: 'Closed book' }).scrollIntoViewIfNeeded()
    await picture('closed-book')
    await page.getByRole('tab', { name: 'Backgrounds' }).click()
    await page.getByLabel('Change', { exact: true }).selectOption('Spine')
    await page.getByRole('region', { name: 'Colors' }).getByRole('button').nth(3).click()
    await picture('cover-spine')
  })
})
