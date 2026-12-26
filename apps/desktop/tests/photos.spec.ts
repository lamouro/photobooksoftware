import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'
import { createBook, difference, newId, type Photo } from '@photobook/core'
import sharp from 'sharp'
import { photoFrame, photoRecord, spec } from '../../../packages/core/tests/sample-book.ts'
import { fingerprintOf } from '../src/main/books/photo-store.ts'
import { BookSession, createBookFile } from '../src/main/books/session.ts'
import {
  answerDialogs,
  bookPath,
  capture,
  closeWindow,
  dropFiles,
  fitsWindow,
  makeBook,
  makeInWindow,
  newWindow,
  shoot,
  type Started,
  test,
} from './app.ts'
import { choose, toggleFlyout } from './reach.ts'

const options = (page: Page) => page.getByRole('listbox').getByRole('option')
const expectPhotos = (page: Page, count: number) =>
  expect(
    page.getByRole('listbox', { name: `${count} photo${count === 1 ? '' : 's'}`, exact: true }),
  ).toBeVisible()
const names = (page: Page) =>
  options(page).evaluateAll((items) => items.map((item) => item.getAttribute('title')))

async function dragToAlbum(page: Page, photo: Locator, album: Locator) {
  await photo.hover()
  await page.mouse.down()
  const albums = page.getByRole('button', { name: 'Albums', exact: true })
  for (const target of [albums, album]) {
    await expect(target).toBeVisible()
    const { x, y, width, height } = (await target.boundingBox())!
    await page.mouse.move(x + width / 2, y + height / 2, { steps: 5 })
  }
  await page.mouse.up()
}

const count = async (page: Page) =>
  parseInt((await page.getByRole('listbox').getAttribute('aria-label')) ?? '', 10)

async function openSaved({ app, home }: Started, info: TestInfo, title: string): Promise<Page> {
  await answerDialogs(app, [bookPath(info, title)])
  return newWindow(app, () => home.getByRole('button', { name: 'Open book' }).click())
}

test('photos are added by window, folder and drop, and duplicates are counted', async ({
  started,
}, info) => {
  const { app } = started
  const paths = await shoot(info.outputPath('camera', 'day 1'), 6)
  writeFileSync(info.outputPath('camera', 'day 1', 'notes.jpg'), 'words')
  const book = await makeInWindow(started, 'Trip')
  await answerDialogs(app, paths.slice(0, 2))
  await book.getByRole('button', { name: 'Add photos' }).last().click()
  await expect(book.getByText('2 added', { exact: true })).toBeVisible()
  await expectPhotos(book, 2)
  await answerDialogs(app, [info.outputPath('camera')])
  await choose(book, 'Other ways to add', 'Add folder')
  await expect(book.getByText('4 added, 2 already here, 1 couldn’t be read')).toBeVisible()
  await capture(book, 'photos-partly-added')
  await book.getByRole('button', { name: 'See which' }).click()
  await expect(book.getByRole('dialog').getByRole('listitem')).toHaveText(
    'notes.jpgIt isn’t a photo',
  )
  await capture(book, 'photos-not-added')
  await book.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const more = await shoot(info.outputPath('second'), 8)
  await dropFiles(
    book,
    book.getByRole('complementary', { name: 'Photos and layouts' }),
    more.slice(6),
  )
  await expect(book.getByText('2 added', { exact: true })).toBeVisible()
  await expectPhotos(book, 8)
  await expect(book).toHaveTitle('Trip – Saved')
  await closeWindow(app, book)
  const again = await openSaved(started, info, 'Trip')
  await expectPhotos(again, 8)
})

test('a dropped picture that is no file on this PC is named, and the rest is added', async ({
  started,
}, info) => {
  const failed: string[] = []
  started.app.process().stderr?.on('data', (data: Buffer) => failed.push(String(data)))
  const book = await makeInWindow(started, 'Trip')
  const panel = book.getByRole('complementary', { name: 'Photos and layouts' })
  await panel.evaluate((element) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['words'], 'from-a-page.jpg', { type: 'image/jpeg' }))
    for (const type of ['dragover', 'drop'])
      element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }))
  })
  await expect(book.getByText('0 added, 1 couldn’t be read')).toBeVisible()
  await book.getByRole('button', { name: 'See which' }).click()
  await expect(book.getByRole('dialog').getByRole('listitem')).toHaveText(
    'from-a-page.jpgIt isn’t saved on this PC. Save it to a folder, then add it from there.',
  )
  await book.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await dropFiles(book, panel, await shoot(info.outputPath('camera'), 1))
  await expect(book.getByText('1 added', { exact: true })).toBeVisible()
  expect(failed.join('')).not.toContain('photos:add')
})

test('photos dropped on a page are added and placed, and survive losing their folder', async ({
  started,
}, info) => {
  const { app } = started
  const folder = info.outputPath('camera')
  const paths = await shoot(folder, 3)
  const book = await makeInWindow(started, 'Trip')
  await dropFiles(book, book.getByRole('application'), paths.slice(0, 1))
  await expect(book.getByTitle('Used 1 time. Show the page')).toBeVisible()
  await answerDialogs(app, paths)
  await book.getByRole('button', { name: 'Add photos' }).click()
  await expectPhotos(book, 3)
  await expect(book).toHaveTitle('Trip – Saved')
  await closeWindow(app, book)
  rmSync(folder, { recursive: true })
  const again = await openSaved(started, info, 'Trip')
  await expect(again.getByText('2 photos can’t be found at full size.')).toBeVisible()
  await expect(options(again).filter({ hasText: 'Can’t find original' })).toHaveCount(2)
})

test('a dropped photo is placed even when its record arrives after the summary', async ({
  started,
}, info) => {
  const paths = await shoot(info.outputPath('camera'), 12)
  const book = await makeInWindow(started, 'Trip')
  await (
    await started.app.browserWindow(book)
  ).evaluate(({ webContents }) => {
    const send = webContents.send.bind(webContents)
    webContents.send = (channel: string, ...values: unknown[]) => {
      setTimeout(() => send(channel, ...values), channel === 'photos:added' ? 1500 : 0)
    }
  })
  await dropFiles(book, book.getByRole('application'), paths)
  const placed = async () => {
    const { pages } = (await book.evaluate(() => window.books.current()))!.book
    const objects = pages.flatMap((page) => page.objects)
    return objects.filter((object) => object.type === 'photo' && object.photoId).length
  }
  await expect.poll(placed).toBe(12)
})

test('cancel keeps what has finished, and closing the book stops the work', async ({
  started,
}, info) => {
  const paths = await shoot(info.outputPath('camera'), 60)
  const big = await sharp({
    create: { width: 7000, height: 5000, channels: 3, background: 'teal' },
  })
    .jpeg()
    .toBuffer()
  for (let index = 0; index < 40; index += 1) {
    const path = info.outputPath('camera', `large ${index}.jpg`)
    writeFileSync(path, Buffer.concat([big, Buffer.from(String(index))]))
    paths.push(path)
  }
  const book = await makeInWindow(started, 'Trip')
  await answerDialogs(started.app, paths)
  await book.getByRole('button', { name: 'Add photos' }).last().click()
  await expect(options(book).first()).toBeVisible()
  await expect(book.getByRole('progressbar', { name: 'Adding photos' })).toBeVisible()
  await expect(book.getByText(/ of 100$/)).toBeVisible()
  await capture(book, 'photos-adding')
  await book.getByRole('button', { name: 'Cancel' }).click()
  await expect(book.getByText(/ added, \d+ not added because you cancelled/)).toBeVisible()
  const kept = await count(book)
  expect(kept).toBeGreaterThan(0)
  expect(kept).toBeLessThan(100)
  await book.getByRole('button', { name: 'Add photos' }).click()
  await expect(book.getByRole('progressbar', { name: 'Adding photos' })).toBeVisible()
  await closeWindow(started.app, book)
  const again = await openSaved(started, info, 'Trip')
  expect(await count(again)).toBeGreaterThanOrEqual(kept)
})

test('a moved folder is found with one choice, and an edited photo is offered', async ({
  started,
}, info) => {
  const { app } = started
  const folder = info.outputPath('camera')
  const paths = await shoot(folder, 5)
  const book = await makeInWindow(started, 'Trip')
  await answerDialogs(app, paths)
  await book.getByRole('button', { name: 'Add photos' }).last().click()
  await expectPhotos(book, 5)
  const moved = info.outputPath('moved')
  renameSync(folder, moved)
  const look = () => book.evaluate(() => window.dispatchEvent(new Event('focus')))
  await look()
  await expect(book.getByText('5 photos can’t be found at full size.')).toBeVisible()
  await capture(book, 'photos-missing')
  await answerDialogs(app, [moved])
  await book.getByRole('button', { name: 'Find photos' }).click()
  await expect(book.getByText('5 photos found.')).toBeVisible()
  await expect(book.getByText('Can’t find original')).toHaveCount(0)
  await book.getByRole('button', { name: 'Got it' }).last().click()

  await sharp({ create: { width: 640, height: 640, channels: 3, background: 'black' } })
    .jpeg()
    .toFile(join(moved, 'IMG_1.jpg'))
  await look()
  await expect(book.getByText('1 photo was edited outside the app.')).toBeVisible()
  await book.getByRole('button', { name: 'Decide' }).click()
  await expect(book.getByRole('dialog')).toContainText('This photo changed. Use the new version?')
  await capture(book, 'photos-changed')
  const before = await options(book).first().locator('img').getAttribute('src')
  await book.getByRole('button', { name: 'Use the new version' }).click()
  await expect(book.getByRole('dialog')).toHaveCount(0)
  expect(await options(book).first().locator('img').getAttribute('src')).not.toBe(before)

  await sharp({ create: { width: 640, height: 640, channels: 3, background: 'white' } })
    .jpeg()
    .toFile(join(moved, 'IMG_2.jpg'))
  await look()
  await book.getByRole('button', { name: 'Decide' }).click()
  await book.getByRole('button', { name: 'Keep this one' }).click()
  await expect(book.getByText('1 photo was edited outside the app.')).toHaveCount(0)
  await expect(book.getByText('1 photo can’t be found at full size.')).toBeVisible()
})

test('5,000 photos scroll smoothly', async ({ started }, info) => {
  const { app, home } = started
  const photos = Array.from({ length: 5000 }, (_, index) =>
    photoRecord(index.toString(16).padStart(64, '0'), {
      name: `IMG_${index}.jpg`,
      takenAt: new Date(1.7e12 + index * 60_000).toISOString().slice(0, 19),
      rating: index % 6,
    }),
  )
  await makeBook(home, 'Large', () => [{ type: 'putPhotos', photos }])
  const begin = Date.now()
  const book = await openSaved(started, info, 'Large')
  await expect(options(book).first()).toBeVisible()
  const opening = Date.now() - begin
  await capture(book, 'library-5000')
  const gaps = await book.evaluate(async () => {
    const grid = document.querySelector('[role=listbox]')
    const times: number[] = []
    for (let step = 0; step < 180; step += 1) {
      times.push(await new Promise<number>(requestAnimationFrame))
      grid?.scrollBy(step % 60 === 59 ? 40_000 : 300, 0)
    }
    return times.slice(1).map((time, index) => time - (times[index] ?? 0))
  })
  const sorted = gaps.toSorted((a, b) => a - b)
  const usual = sorted[Math.floor(sorted.length * 0.95)] ?? 0
  await toggleFlyout(book, 'Filter')
  const typing = Date.now()
  await book.getByLabel('Search photos').fill('IMG_4999')
  await expectPhotos(book, 1)
  const searching = Date.now() - typing
  info.annotations.push({
    type: 'library',
    description: `opened in ${opening} ms, 95% of frames under ${usual.toFixed()} ms, longest ${sorted.at(-1)?.toFixed()} ms, search ${searching} ms`,
  })
  expect(usual).toBeLessThan(34)
  expect(searching).toBeLessThan(1000)
  await closeWindow(app, book)
})

for (const scale of [1, 2]) {
  test.describe(`pictures at ${scale * 100}%`, () => {
    test.use({ scale })

    test('the library, its keys, albums, filters and preview', async ({ started }, info) => {
      const { app, home } = started
      const paths = await shoot(info.outputPath('camera'), 14)
      const book = await makeInWindow(started, 'Trip')
      const frame = await app.browserWindow(book)
      await frame.evaluate((shown) => shown.setSize(1100, 700))
      await capture(book, 'library-empty')
      await answerDialogs(app, paths)
      await book.getByRole('button', { name: 'Add photos' }).last().click()
      await expectPhotos(book, 14)
      await toggleFlyout(book, 'Sort')
      await book.getByLabel('Sort by').selectOption('File name')
      expect((await names(book)).slice(0, 3)).toEqual(['IMG_1.jpg', 'IMG_2.jpg', 'IMG_3.jpg'])
      await book.getByLabel('Order').selectOption('Largest or newest first')
      expect((await names(book))[0]).toBe('IMG_14.jpg')
      await book.getByLabel('Order').selectOption('Smallest or oldest first')
      await toggleFlyout(book, 'Sort')

      const grid = book.getByRole('listbox')
      await grid.focus()
      await book.keyboard.press('ArrowRight')
      await book.keyboard.press('5')
      await book.keyboard.press('f')
      await expect(options(book).first()).toHaveAccessibleName('IMG_1.jpg, Favorite, 5 stars')
      await book.keyboard.press('ArrowRight')
      await book.keyboard.press('3')
      await book.keyboard.press('0')
      await expect(options(book).nth(1)).toHaveAccessibleName('IMG_2.jpg')
      await book.keyboard.press('ArrowRight')
      await book.keyboard.press('x')
      await expectPhotos(book, 13)

      await options(book)
        .first()
        .click({ modifiers: ['Control'] })
      await options(book)
        .nth(2)
        .click({ modifiers: ['Shift'] })
      await expect(book.getByText('3 selected')).toBeVisible()
      await toggleFlyout(book, 'Albums')
      await book.getByRole('button', { name: 'New album' }).click()
      await book.getByLabel('Album name').fill('Beach')
      await capture(book, 'library-new-album')
      await book.keyboard.press('Enter')
      await dragToAlbum(book, options(book).first(), book.getByRole('button', { name: 'Beach 0' }))
      await expect(book.getByRole('button', { name: 'Beach 3' })).toBeVisible()
      await book.getByRole('button', { name: 'New album' }).click()
      await book.getByLabel('Album name').fill('Sea')
      await book.getByRole('button', { name: 'Create album' }).click()
      await choose(book, 'Add to album', 'Sea')
      await toggleFlyout(book, 'Albums')
      await expect(book.getByRole('button', { name: 'Sea 3' })).toBeVisible()
      await book.getByRole('button', { name: 'More for Sea' }).click()
      await book.getByRole('menuitem', { name: 'Move up' }).click()
      await expect(book.getByRole('list', { name: 'Albums' }).getByRole('listitem')).toContainText([
        'All photos',
        'Sea',
        'Beach',
      ])
      await capture(book, 'library-albums')
      await toggleFlyout(book, 'Albums')

      await options(book).nth(3).dragTo(book.getByRole('application'))
      const firstPage = book
        .getByRole('navigation', { name: 'Pages' })
        .getByRole('button', { name: 'Page 1', exact: true })
      const used = book.getByTitle('Used 1 time. Show the page')
      await expect(used).toBeVisible()
      await book.getByRole('button', { name: 'Next pages' }).click()
      await expect(firstPage).not.toHaveAttribute('aria-current')
      await used.click()
      await expect(firstPage).toHaveAttribute('aria-current', 'page')
      await capture(book, 'library')

      await options(book).nth(3).click()
      await grid.focus()
      await book.keyboard.press('Space')
      const dialog = book.getByRole('dialog')
      await expect(dialog.getByRole('heading')).toHaveText('IMG_5.jpg')
      await expect(dialog).toContainText('900 × 600')
      await expect(dialog).toContainText('4.5 × 3.0 in')
      await expect(dialog).toContainText('Page 1')
      await capture(book, 'library-preview')
      await book.keyboard.press('ArrowRight')
      await expect(dialog.getByRole('heading')).toHaveText('IMG_6.jpg')
      await book.keyboard.press('4')
      await expect(dialog).toContainText('4 stars')
      await book.keyboard.press('Space')
      await expect(dialog).toHaveCount(0)

      await options(book).nth(3).click()
      await book.getByRole('button', { name: 'Remove from book' }).click()
      await expect(dialog).toContainText('Used on: Page 1.')
      await capture(book, 'library-remove')
      await dialog.getByRole('button', { name: 'Remove' }).click()
      await expectPhotos(book, 12)

      await book.getByRole('button', { name: 'Filter', exact: true }).click()
      await book.getByLabel('Favorites only').check()
      await expectPhotos(book, 1)
      await capture(book, 'library-filter')
      await book
        .getByRole('region', { name: 'Filter' })
        .getByLabel('Shape')
        .selectOption('Portrait')
      await expect(book.getByText('No photos match.')).toBeVisible()
      await capture(book, 'library-no-match')
      await book.getByRole('button', { name: 'Clear filters' }).last().click()
      await expectPhotos(book, 12)
      await toggleFlyout(book, 'Filter')
      await book.getByRole('button', { name: 'Fill the window' }).click()
      expect(await fitsWindow(book)).toBe(true)
      await capture(book, 'library-full')

      await makeBook(home, 'Marks', ({ pages }) => {
        const marks: Partial<Photo>[] = [
          { width: 100, height: 90 },
          { fromRawPreview: true },
          { sourcePath: null, rating: 4, favorite: true },
        ]
        const photos = marks.map((mark) => photoRecord(newId(), mark))
        return [
          { type: 'putPhotos', photos },
          { type: 'addObjects', pageId: pages[0]!.id, objects: [photoFrame(photos[1]!.id)] },
        ]
      })
      const marked = await openSaved(started, info, 'Marks')
      await expect(marked.getByText('Can’t find original').first()).toBeVisible()
      await marked.evaluate(() => window.settings.change({ interfaceSize: 1.5 }))
      const small = await app.browserWindow(marked)
      await small.evaluate((shown) => shown.setSize(1100, 700))
      await expect.poll(() => marked.evaluate(() => devicePixelRatio)).toBe(scale * 1.5)
      expect(await fitsWindow(marked)).toBe(true)
      await capture(marked, 'library-large')
      await marked.evaluate(() => (document.body.style.letterSpacing = '0.15em'))
      expect(await fitsWindow(marked)).toBe(true)
    })
  })
}

const named = (name: string, index: number) =>
  photoRecord(String(index).repeat(64), { name, sourceKind: 'phone' })

test('selected photos that a search hides are left out of a drag and an album', async ({
  started,
}, info) => {
  const photos = ['beach-1.jpg', 'city-1.jpg', 'city-2.jpg', 'city-3.jpg'].map(named)
  await makeBook(started.home, 'Trip', () => [
    { type: 'putPhotos', photos },
    { type: 'changeBook', values: { albums: [{ id: 'sea', name: 'Sea', photoIds: [] }] } },
  ])
  const page = await openSaved(started, info, 'Trip')
  const beach = page.getByRole('option', { name: /beach-1/ })
  const search = async (words: string) => {
    await toggleFlyout(page, 'Filter')
    await page.getByLabel('Search photos').fill(words)
    await toggleFlyout(page, 'Filter')
    await expect(page.getByLabel('Search photos')).toBeHidden()
  }
  const sea = page.getByRole('button', { name: /^Sea/ })
  await beach.click({ modifiers: ['Control'] })
  await page.keyboard.press('Control+a')
  await expect(page.getByText('4 selected')).toBeVisible()
  await search('beach')
  await expect(page.getByText('1 selected')).toBeVisible()
  await dragToAlbum(page, beach, sea)
  await expect(sea).toHaveText(/Sea\s*1$/)
  await search('')
  await beach.click({ modifiers: ['Control'] })
  await page.keyboard.press('Control+a')
  await page.getByRole('button', { name: 'Add to album' }).click()
  await page.getByRole('menuitem', { name: 'Sea' }).click()
  await toggleFlyout(page, 'Albums')
  await sea.click()
  await toggleFlyout(page, 'Album: Sea')
  await expectPhotos(page, 4)
  await search('beach')
  await expect(page.getByText('1 selected')).toBeVisible()
  await page.getByRole('button', { name: 'Add to album' }).click()
  await page.getByRole('menuitem', { name: 'Remove from album' }).click()
  await toggleFlyout(page, 'Album: Sea')
  await expect(sea).toHaveText(/Sea\s*3$/)
})

test('hiding a photo in the large preview goes on to the next one', async ({ started }, info) => {
  await makeBook(started.home, 'Trip', () => [
    { type: 'putPhotos', photos: ['a.jpg', 'b.jpg', 'c.jpg'].map(named) },
  ])
  const page = await openSaved(started, info, 'Trip')
  await page.getByRole('option', { name: /^b\.jpg/ }).click({ modifiers: ['Control'] })
  await page.keyboard.press('Space')
  const dialog = page.getByRole('dialog')
  for (const name of ['b.jpg', 'c.jpg', 'a.jpg']) {
    await expect(dialog.getByRole('heading', { name })).toBeVisible()
    await page.keyboard.press('x')
  }
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('option', { name: /^a\.jpg/ }).click({ modifiers: ['Control'] })
  await page.waitForTimeout(500)
  await expect(dialog).toHaveCount(0)
})

test('script in the page cannot read a file that nobody chose', async ({ started }, info) => {
  const [path] = (await shoot(info.outputPath('private'), 1)) as [string]
  const page = await makeInWindow(started, 'Trip')
  const { book, sessionId } = (await page.evaluate(() => window.books.current()))!
  const photo = photoRecord('0'.repeat(64), { sourcePath: path })
  const change = difference(book, { ...book, photos: { [photo.id]: photo } })
  const read = await page.evaluate(
    async ([id, photoId, sent]) => {
      const { saved } = await window.books.save(id, sent)
      return [saved, await window.photos.update(id, photoId)]
    },
    [sessionId, photo.id, change] as const,
  )
  expect(read).toEqual([true, null])
})

test('a photo on a strange network drive is not looked for until a folder is chosen', async ({
  started,
}, info) => {
  const folder = info.outputPath('camera')
  const [path] = (await shoot(folder, 1)) as [string]
  const fingerprint = fingerprintOf(readFileSync(path))
  const made = await createBookFile(createBook(spec, { title: 'Trip' }), {
    booksFolder: info.outputPath('documents', 'Photo Books'),
    backupsFolder: info.outputPath('backups'),
    version: '1.0.0',
  })
  if (!(made instanceof BookSession)) throw new Error('No book')
  const photo = photoRecord(fingerprint, {
    name: 'IMG_1.jpg',
    sourcePath: '\\\\server.example\\share\\IMG_1.jpg',
  })
  made.save(difference(made.book, { ...made.book, photos: { [photo.id]: photo } }))
  made.close()
  const page = await openSaved(started, info, 'Trip')
  await expect(page.getByText('1 photo on a strange network drive was not checked.')).toBeVisible()
  await capture(page, 'photos-unchecked')
  await answerDialogs(started.app, [folder])
  await page.getByRole('button', { name: 'Look for photos' }).click()
  await expect(page.getByText('1 photo found.')).toBeVisible()
  await expect(page.getByText(/network drive/)).toHaveCount(0)
})

test('a double-click enlarges a photo and leaves the page as it was', async ({ started }, info) => {
  await makeBook(started.home, 'Trip', () => [
    { type: 'putPhotos', photos: ['a.jpg', 'b.jpg', 'c.jpg'].map(named) },
  ])
  const page = await openSaved(started, info, 'Trip')
  const placed = () =>
    page.evaluate(async () => {
      const opened = await window.books.current()
      return opened?.book.pages.flatMap(({ objects }) => objects).length
    })
  const dialog = page.getByRole('dialog')
  const isSaved = () => expect(page).toHaveTitle('Trip – Saved')
  await page.getByRole('option', { name: /^a\.jpg/ }).click()
  await isSaved()
  expect(await placed()).toBe(1)
  await page.getByRole('option', { name: /^b\.jpg/ }).dblclick()
  await expect(dialog.getByRole('heading', { name: 'b.jpg' })).toBeVisible()
  await isSaved()
  expect(await placed()).toBe(1)
  await page.keyboard.press('Space')
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Not used', exact: true }).click()
  await page.getByRole('option', { name: /^b\.jpg/ }).dblclick()
  await expect(dialog.getByRole('heading', { name: 'b.jpg' })).toBeVisible()
  await isSaved()
  expect(await placed()).toBe(1)
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await page.getByRole('option', { name: /^a\.jpg/ }).dblclick({ modifiers: ['Control'] })
  await expect(dialog.getByRole('heading', { name: 'a.jpg' })).toBeVisible()
  await isSaved()
  expect(await placed()).toBe(1)
})
