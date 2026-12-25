import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type TestInfo } from '@playwright/test'
import {
  type Book,
  countLostFaces,
  isAnalysed,
  isBook,
  type PhotoFrame,
  usualEnhance,
} from '@photobook/core'
import sharp from 'sharp'
import { BookFile } from '../src/main/books/book-file.ts'
import { answerDialogs, bookPath, capture, newWindow, test } from './app.ts'

const face = 'packages/photos/samples/portrait.jpg'

async function shootPeople(folder: string, count: number): Promise<string[]> {
  mkdirSync(folder, { recursive: true })
  return Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const [width, height] = index % 3 ? [2400, 1350] : [1350, 2400]
      const side = 560 + (index % 4) * 60
      const isLate = index % 2 === 1
      const picture = sharp({
        create: { width, height, channels: 3, background: `hsl(${index * 47}, 30%, 45%)` },
      }).composite([
        {
          input: await sharp(face).resize(side, side).modulate({ brightness: 0.8 }).toBuffer(),
          left: isLate ? width - side : 0,
          top: index % 4 < 2 ? 0 : height - side,
        },
      ])
      const minutes = String((index * 7) % 60).padStart(2, '0')
      const hour = String(9 + Math.floor(index / 8)).padStart(2, '0')
      const path = join(folder, `IMG_20240610_${hour}${minutes}00.jpg`)
      writeFileSync(path, await picture.jpeg().toBuffer())
      return path
    }),
  )
}

function savedBook(info: TestInfo): Book {
  const file = BookFile.open(bookPath(info, 'Our people'), true)
  const { book } = file.read()
  file.close()
  if (!isBook(book)) throw new Error('The saved book is broken')
  return book
}

const framesOf = ({ pages }: Book) =>
  pages.flatMap(({ objects }) =>
    objects.filter((object): object is PhotoFrame => object.kind === 'photo'),
  )

test('added photos are analysed, enhanced and drafted with their faces in view', async ({
  started: { app, home },
}, info) => {
  test.setTimeout(180_000)
  await home.evaluate(() => window.settings.change({ autoEnhance: true }))
  const paths = await shootPeople(info.outputPath('camera'), 24)
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('Our people')
  await home.getByRole('radio', { name: /Sort my photos into pages/ }).check()
  const page = await newWindow(app, () => home.getByRole('button', { name: 'Create book' }).click())
  await answerDialogs(app, paths)
  const dialog = page.getByRole('dialog', { name: 'Auto-sort' })
  await dialog.getByRole('button', { name: 'Add photos' }).click()
  await dialog.getByText('More choices').click()
  await dialog.getByRole('switch', { name: /blurry/i }).uncheck()
  const start = dialog.getByRole('button', { name: 'Sort into pages' })
  await expect(start).toBeEnabled({ timeout: 60_000 })
  await start.click()
  await expect(page.getByText(/^Sorted \d+ photos/)).toBeVisible({ timeout: 60_000 })
  await expect
    .poll(() => Object.values(savedBook(info).photos).filter(isAnalysed).length, {
      timeout: 90_000,
    })
    .toBe(24)
  await expect(page).toHaveTitle('Our people – Saved')

  const book = savedBook(info)
  const photos = Object.values(book.photos)
  expect(photos.every(({ enhance }) => enhance === usualEnhance)).toBe(true)
  expect(photos.filter(({ analysis }) => analysis?.faces.length).length).toBeGreaterThan(20)
  const frames = framesOf(book).filter(({ photoId }) => photoId)
  expect(new Set(frames.map(({ photoId }) => photoId)).size).toBe(24)
  expect(frames.every(({ look }) => look.enhance === usualEnhance)).toBe(true)
  const alone = frames.filter(({ groupId }) => groupId === null)
  const cut = alone.filter(
    (frame) => countLostFaces(book.photos[frame.photoId!]!, frame, frame.crop) > 0,
  )
  expect(cut.length / alone.length).toBeLessThanOrEqual(0.05)

  await page.waitForTimeout(1500)
  await capture(page, 'smart-draft')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  const check = page.getByRole('complementary', { name: 'Book check' })
  await expect(check.getByRole('status')).toContainText('to fix before printing')
  await expect(check.getByText(/text box is empty/i)).toHaveCount(0)
  await page.getByRole('button', { name: 'Close the check' }).click()

  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeDisabled()
  await page.getByRole('button', { name: /^Redo/ }).click()
  await expect.poll(() => framesOf(savedBook(info)).length).toBe(framesOf(book).length)
  expect(framesOf(savedBook(info)).map(({ crop }) => crop)).toEqual(
    framesOf(book).map(({ crop }) => crop),
  )
})
