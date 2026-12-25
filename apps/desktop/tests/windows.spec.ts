import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { applyCommands, createBook, difference, newId } from '@photobook/core'
import sharp from 'sharp'
import { photoRecord, spec, storyOf, textBox } from '../../../packages/core/tests/sample-book.ts'
import { BookFile } from '../src/main/books/book-file.ts'
import { fingerprintOf } from '../src/main/books/photo-store.ts'
import { BookSession, createBookFile } from '../src/main/books/session.ts'
import {
  answerDialogs,
  bookPath,
  capture,
  closeWindow,
  dropFiles,
  fitsWindow,
  launchArgs,
  makeBook,
  makeInWindow,
  newWindow,
  start,
  test,
} from './app.ts'

const card = /Holiday/

test('a new book opens in its own window, once', async ({ started }, info) => {
  const { app, home } = started
  const create = async (title: string) => {
    await home.getByRole('button', { name: 'New book' }).first().click()
    await home.getByLabel('Title').fill(title)
    const begin = Date.now()
    const page = await newWindow(app, () =>
      home.getByRole('button', { name: 'Create book' }).click(),
    )
    await expect(page.getByRole('main')).toBeVisible()
    return { page, taken: Date.now() - begin }
  }
  const { page: book, taken } = await create('Holiday')
  const tries = [taken]
  while (tries.length < 3 && Math.min(...tries) >= 2000) {
    const again = await create(`Try ${tries.length}`)
    tries.push(again.taken)
    await closeWindow(app, again.page)
  }
  expect(Math.min(...tries)).toBeLessThan(2000)
  await expect(book).toHaveTitle('Holiday – Saved')
  expect(existsSync(bookPath(info, 'Holiday'))).toBe(true)
  await home.getByRole('button', { name: card }).first().click()
  await answerDialogs(app, [bookPath(info, 'Holiday')])
  await home.getByRole('button', { name: 'Open book' }).click()
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.getTitle() ?? ''),
    )
    .toContain('Holiday')
  expect(app.windows()).toHaveLength(2)
  await book.evaluate(() => window.books.showHome())
  expect(app.windows()).toHaveLength(2)
})

test('Ctrl+N and Ctrl+O work on Home', async ({ started }) => {
  const { app, home } = started
  await expect(home.getByRole('heading')).toBeVisible()
  await answerDialogs(app, [])
  await home.keyboard.press('Control+o')
  await home.keyboard.press('Control+n')
  await expect(home.getByRole('heading', { name: 'New book' })).toBeVisible()
  await home.getByRole('button', { name: 'Back' }).click()
  await expect(home.getByRole('heading', { name: 'Make your first book' })).toBeVisible()
})

test('a second start hands its book to the running app', async ({ started }, info) => {
  const { app, home } = started
  await makeBook(home, 'Holiday')
  const electron = String(createRequire(import.meta.url)('electron'))
  const again = (args: string[]) =>
    new Promise<number | null>((resolve) => {
      spawn(electron, launchArgs(info, { args })).once('exit', resolve)
    })
  const book = await newWindow(app, () => again([bookPath(info, 'Holiday')]))
  await expect(book).toHaveTitle('Holiday – Saved')
  expect(await again([bookPath(info, 'Holiday')])).toBe(0)
  expect(await again([])).toBe(0)
  expect(app.windows()).toHaveLength(2)
})

test('double-clicking a book opens only that book', async ({ browserName: _name }, info) => {
  const first = await start(info)
  await makeBook(first.home, 'Holiday')
  await first.app.close()
  const { app, home: book } = await start(info, { args: [bookPath(info, 'Holiday')] })
  await expect(book).toHaveTitle('Holiday – Saved')
  expect(app.windows()).toHaveLength(1)
  const home = await newWindow(app, () => book.evaluate(() => window.books.showHome()))
  await expect(home.getByRole('button', { name: card }).first()).toBeVisible()
  await app.close()
})

test('size, position and the maximized state are remembered', async ({
  browserName: _name,
}, info) => {
  const first = await start(info)
  const screenWidth = await first.app.evaluate(
    ({ screen }) => screen.getPrimaryDisplay().size.width,
  )
  const bounds = { x: 20, y: 30, width: screenWidth > 1200 ? 1150 : 1100, height: 720 }
  await first.app.evaluate(({ BrowserWindow }, wanted) => {
    const [window] = BrowserWindow.getAllWindows()
    window?.setBounds(wanted)
  }, bounds)
  const ended = new Promise<void>((resolve) => {
    first.app.once('close', () => resolve())
  })
  await closeWindow(first.app, first.home)
  await ended
  const saved = JSON.parse(readFileSync(info.outputPath('data', 'home-window.json'), 'utf8'))
  expect(saved).toEqual({ ...bounds, maximized: false })
  const second = await start(info)
  const now = await second.app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows()
    return { bounds: window?.getBounds(), least: window?.getMinimumSize() }
  })
  expect(now).toEqual({ bounds, least: [1100, 700] })
  await second.app.close()
})

for (const scale of [1.25, 1.5, 3]) {
  test(`Home is drawn sharp at ${scale * 100}%`, async ({ browserName: _name }, info) => {
    const { app, home } = await start(info, { scale })
    await expect(home.getByRole('heading')).toBeVisible()
    expect(await home.evaluate(() => devicePixelRatio)).toBe(scale)
    expect(await fitsWindow(home)).toBe(true)
    await app.close()
  })
}

for (const scale of [1, 2]) {
  test.describe(`pictures at ${scale * 100}%`, () => {
    test.use({ scale })

    test('Home and its books', async ({ started }, info) => {
      const { app, home } = started
      await expect(home.getByRole('heading')).toBeVisible()
      await capture(home, 'home-empty')
      await makeBook(home, 'Holiday', ({ cover }) => {
        const story = storyOf('Holiday by the sea')
        const box = { ...textBox(story.id), id: newId(), x: 620, y: 200, width: 480, height: 200 }
        return [
          { type: 'putStories', stories: [story] },
          { type: 'addObjects', pageId: cover.id, objects: [box] },
          {
            type: 'changePage',
            pageId: cover.id,
            values: {
              background: { kind: 'color', color: { space: 'rgb', r: 40, g: 90, b: 110 } },
            },
          },
        ]
      })
      await makeBook(home, 'A year with a very long title that does not fit on one line')
      await makeBook(home, 'Gone')
      await answerDialogs(app, [])
      for (const name of ['Holiday', 'Gone']) {
        await answerDialogs(app, [bookPath(info, name)])
        const book = await newWindow(app, () =>
          home.getByRole('button', { name: 'Open book' }).click(),
        )
        await expect(book).toHaveTitle(`${name} – Saved`)
        if (name === 'Holiday') await expect(home.locator('img.home-cover')).toBeVisible()
        await closeWindow(app, book)
      }
      renameSync(bookPath(info, 'Gone'), info.outputPath('Gone.pbook'))
      await home.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(home.getByText('Moved or deleted')).toBeVisible()
      await capture(home, 'home-books')

      await home.getByRole('button', { name: 'More for Holiday' }).click()
      await expect(home.getByRole('menuitem')).toHaveText([
        'Open',
        'Rename',
        'Duplicate',
        'Show in folder',
        'Restore a backup',
        'Remove from list',
      ])
      await capture(home, 'home-menu')
      await home.getByRole('menuitem', { name: 'Duplicate' }).click()
      await expect(home.getByRole('button', { name: /^Holiday copy/ })).toBeVisible()
      expect(existsSync(bookPath(info, 'Holiday copy'))).toBe(true)

      await home.getByRole('button', { name: /^Holiday copy/ }).click({ button: 'right' })
      await home.getByRole('menuitem', { name: 'Rename' }).click()
      await home.getByLabel('Title').fill('Winter')
      await capture(home, 'home-rename')
      await home.getByRole('dialog').getByRole('button', { name: 'Rename' }).click()
      await expect(home.getByRole('button', { name: /^Winter/ })).toBeVisible()
      expect(existsSync(bookPath(info, 'Winter'))).toBe(true)
      expect(existsSync(bookPath(info, 'Holiday copy'))).toBe(false)

      await home.getByRole('button', { name: 'More for Winter' }).click()
      await home.getByRole('menuitem', { name: 'Remove from list' }).click()
      await capture(home, 'home-remove')
      await home.getByRole('dialog').getByRole('button', { name: 'Remove from list' }).click()
      await expect(home.getByRole('button', { name: /^Winter/ })).toHaveCount(0)
      expect(existsSync(bookPath(info, 'Winter'))).toBe(true)

      await answerDialogs(app, [info.outputPath('Gone.pbook')])
      const found = await newWindow(app, () =>
        home.getByRole('button', { name: 'Find', exact: true }).click(),
      )
      await expect(found).toHaveTitle('Gone – Saved')
      await expect(home.getByText('Moved or deleted')).toHaveCount(0)

      await home.getByRole('button', { name: 'More for Holiday' }).click()
      await home.getByRole('menuitem', { name: 'Restore a backup' }).click()
      const dialog = home.getByRole('dialog')
      await expect(dialog.getByRole('img', { name: 'Page 1' }).first()).toBeVisible()
      await capture(home, 'home-backups')
      await home.evaluate(async () => {
        window.dispatchEvent(new Event('focus'))
        await window.home.state()
      })
      await home.waitForTimeout(300)
      const restored = await newWindow(app, () =>
        dialog.getByRole('button', { name: 'Open this backup' }).click(),
      )
      await expect(restored).toHaveTitle('Holiday – Saved')
      const log = readFileSync(info.outputPath('data', 'Logs', 'app.log'), 'utf8')
      expect(log).not.toContain('Request failed')
      expect(await home.evaluate(() => window.home.state())).toMatchObject({
        books: expect.arrayContaining([expect.objectContaining({ title: 'Holiday' })]),
      })
    })

    test('Home with 24 books', async ({ browserName: _name }, info) => {
      const entries = Array.from({ length: 24 }, (_, index) => ({
        path: info.outputPath(`Book ${index + 1}.pbook`),
        title: `Book ${index + 1}`,
        size: ['5x5', '7x7', '8x10', '10x8', '12x12', '13x11'][index % 6],
        pages: 20 + index * 2,
        openedAt: Date.now() - index * 86_400_000,
      }))
      for (const { path } of entries) writeFileSync(path, '')
      mkdirSync(info.outputPath('data'), { recursive: true })
      writeFileSync(info.outputPath('data', 'recent-books.json'), JSON.stringify(entries))
      const { app, home } = await start(info, { scale })
      await expect(home.getByRole('article')).toHaveCount(24)
      expect(await fitsWindow(home)).toBe(true)
      await capture(home, 'home-full')
      await app.close()
    })

    test('a new book and books that do not open', async ({ started }, info) => {
      const { app, home } = started
      await home.getByRole('button', { name: 'New book' }).first().click()
      await expect(home.getByLabel('Title')).toBeVisible()
      await capture(home, 'new-book')
      await home.getByRole('button', { name: 'Back' }).click()
      const wrong = info.outputPath('words.pbook')
      writeFileSync(wrong, 'These are only words')
      await answerDialogs(app, [wrong])
      await home.getByRole('button', { name: 'Open book' }).click()
      await expect(
        home.getByText('This book’s file is damaged and there is no backup'),
      ).toBeVisible()
      await capture(home, 'home-not-opened')
      await home.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
      await answerDialogs(app, [info.outputPath('nowhere.pbook')])
      await home.getByRole('button', { name: 'Open book' }).click()
      await expect(home.getByText('This book was moved or deleted.')).toBeVisible()
    })

    test('a book that is damaged, crashed, open elsewhere or cannot be saved', async ({
      started,
    }, info) => {
      const { app, home } = started
      await makeBook(home, 'Holiday')
      const path = bookPath(info, 'Holiday')
      const open = async (file: string) => {
        await answerDialogs(app, [file])
        return newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
      }
      writeFileSync(`${path}-lock`, '')
      const crashed = await open(path)
      await expect(crashed.getByText('The app closed unexpectedly.')).toBeVisible()
      await capture(crashed, 'book-crashed')
      const other = await start(info, { scale, data: 'other' })
      await answerDialogs(other.app, [path])
      const viewing = await newWindow(other.app, () =>
        other.home.getByRole('button', { name: 'Open book' }).click(),
      )
      await expect(viewing.getByText('This book is open somewhere else')).toBeVisible()
      await expect(viewing.getByRole('button', { name: 'Add photos' }).first()).toBeDisabled()
      await expect(viewing.getByRole('group', { name: 'Tour' })).toHaveCount(0)
      await capture(viewing, 'book-read-only')
      const copy = info.outputPath('Copy.pbook')
      await answerDialogs(other.app, [copy])
      await viewing.getByRole('button', { name: 'Save a copy' }).click()
      await expect(viewing).toHaveTitle('Holiday – Saved')
      expect(existsSync(copy)).toBe(true)
      await other.app.close()
      await closeWindow(app, crashed)

      const damaged = info.outputPath('Damaged.pbook')
      cpSync(path, damaged)
      const bytes = readFileSync(damaged)
      writeFileSync(damaged, bytes.fill(7, 5000, 40_000))
      const recovered = await open(path)
      await closeWindow(app, recovered)
      cpSync(damaged, path)
      const rescued = await open(path)
      await expect(rescued.getByText('This book’s file is damaged.')).toBeVisible()
      await capture(rescued, 'book-recovered')

      const book = await makeInWindow(started, 'Moving')
      await expect(book).toHaveTitle('Moving – Saved')
      await app.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('books:save')
        ipcMain.handle('books:save', () => ({ saved: false, reason: 'full' }))
      })
      const photo = info.outputPath('photo.png')
      const create = { width: 900, height: 600, channels: 3, background: 'teal' } as const
      await sharp({ create }).toFile(photo)
      await dropFiles(book, book.getByRole('complementary', { name: 'Photos and layouts' }), [
        photo,
      ])
      await expect(book.getByText('There’s no space left on this drive')).toBeVisible()
      await capture(book, 'book-not-saved')
      await answerDialogs(app, [info.outputPath('Elsewhere.pbook')])
      await book.getByRole('button', { name: 'Save somewhere else' }).click()
      await expect(book.getByText('There’s no space left on this drive')).toBeHidden()
      expect(existsSync(info.outputPath('Elsewhere.pbook'))).toBe(true)
    })
  })
}

const phonePhotos = 150

async function makeHeavyBook(info: TestInfo): Promise<string> {
  const made = await createBookFile(createBook(spec, { title: 'Holiday' }), {
    booksFolder: info.outputPath('documents', 'Photo Books'),
    backupsFolder: info.outputPath('data', 'Backups'),
    version: '1.0.0',
  })
  if (!(made instanceof BookSession)) throw new Error('No book')
  const photos = Array.from({ length: phonePhotos }, () => {
    const original = randomBytes(1_500_000)
    const fingerprint = fingerprintOf(original)
    const preview = original.subarray(0, 300_000)
    made.photos.put(fingerprint, { original, preview, thumbnail: original.subarray(0, 9000) })
    return photoRecord(fingerprint, { sourceKind: 'phone' })
  })
  made.save(difference(made.book, applyCommands(made.book, [{ type: 'putPhotos', photos }])))
  made.close()
  return made.path
}

async function duplicateHoliday(home: Page): Promise<void> {
  await home.getByRole('button', { name: 'More for Holiday' }).click()
  await home.getByRole('menuitem', { name: 'Duplicate' }).click()
  await home.waitForTimeout(300)
}

test('a book opened while Home duplicates it stays open and saves', async ({ started }, info) => {
  test.setTimeout(120_000)
  const { app, home } = started
  await answerDialogs(app, [await makeHeavyBook(info)])
  const first = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await first.getByRole('application').waitFor()
  await closeWindow(app, first)
  await duplicateHoliday(home)
  const page = await newWindow(app, () =>
    home
      .getByRole('button', { name: /^Holiday/ })
      .first()
      .click(),
  )
  await page.getByRole('application').waitFor()
  await expect(home.locator('.card-title', { hasText: 'Holiday copy' })).toBeVisible({
    timeout: 60_000,
  })
  await page.keyboard.press('p')
  await expect(page.locator('.save-status')).toHaveText('Saved')
  await page.waitForTimeout(1500)
  await expect(page.locator('.save-status')).toHaveText('Saved')
})

test('a duplicate is whole when the book is closed meanwhile', async ({ started }, info) => {
  test.setTimeout(120_000)
  const { app, home } = started
  const path = await makeHeavyBook(info)
  await answerDialogs(app, [path])
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await page.getByRole('application').waitFor()
  await duplicateHoliday(home)
  await closeWindow(app, page)
  await expect(home.locator('.card-title', { hasText: 'Holiday copy' })).toBeVisible({
    timeout: 60_000,
  })
  await expect(home.getByRole('dialog')).toHaveCount(0)
  const file = BookFile.open(bookPath(info, 'Holiday copy'), true)
  const kept = file.photos.keys().filter(({ kind }) => kind === 'original')
  file.close()
  expect(kept).toHaveLength(phonePhotos)
  expect(existsSync(`${path}-lock`)).toBe(false)
})

test('a duplicate that lacks photos says so', async ({ started }, info) => {
  const { app, home } = started
  const photo = photoRecord('0'.repeat(64), { sourceKind: 'phone' })
  await makeBook(home, 'Holiday', () => [{ type: 'putPhotos', photos: [photo] }])
  await answerDialogs(app, [bookPath(info, 'Holiday')])
  await newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
  await duplicateHoliday(home)
  await expect(home.getByRole('dialog', { name: 'The copy is not complete' })).toBeVisible()
  expect(existsSync(bookPath(info, 'Holiday copy'))).toBe(true)
})
