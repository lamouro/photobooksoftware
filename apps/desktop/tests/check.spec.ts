import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { type Book, type Command, type Id, newId } from '@photobook/core'
import type { Warning } from '@photobook/render/check'
import { photoFrame, storyOf, textBox } from '../../../packages/core/tests/sample-book.ts'
import { capture, test } from './check/desk.ts'

const breakBook = (book: Book, [photoId]: Id[]): Command[] => {
  const long = storyOf(
    'A long day on the beach with far too many words for one small box. '.repeat(6),
  )
  const [first, second, third] = book.pages
  return [
    { type: 'putStories', stories: [long] },
    {
      type: 'addObjects',
      pageId: first!.id,
      objects: [{ ...textBox(long.id), x: 60, y: 420, width: 200, height: 60 }],
    },
    {
      type: 'addObjects',
      pageId: second!.id,
      objects: [
        photoFrame(photoId!, { x: 120, y: 560, width: 380, height: 100, crop: softCrop }),
        photoFrame(null, { x: 430, y: 60, width: 80, height: 60 }),
      ],
    },
    {
      type: 'deleteObjects',
      pageId: third!.id,
      objectIds: third!.objects.map(({ id }) => id),
    },
  ]
}
const softCrop = {
  x: 0.5,
  y: 0.5,
  zoom: 4,
  angle: 0,
  quarterTurns: 0 as const,
  flipX: false,
  flipY: false,
  fit: 'cover' as const,
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Book check' })
const ready = (page: Page) =>
  expect(panel(page)).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })

test('a clean book shows nothing to fix', async ({ desk }) => {
  const { page } = desk
  await desk.open({ name: 'check' })
  await ready(page)
  await expect(page.getByText('No problems found.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(0)
  await capture(page, 'check-clean')
})

test('problems are listed, shown, fixed and accepted', async ({ desk }) => {
  const { page } = desk
  await desk.open({ name: 'check' }, { change: breakBook })
  await ready(page)
  await capture(page, 'check-problems')
  await expect(page.getByRole('heading', { name: 'Fix before printing' })).toBeVisible()
  const overflow = page.getByRole('listitem').filter({ hasText: 'longer than its box' })
  await expect(overflow).toHaveCount(1)
  await overflow.getByRole('button', { name: /^Show, / }).click()
  expect(await page.evaluate(() => screens.events().length)).toBe(1)
  await overflow.getByRole('button', { name: /^Grow box/ }).click()
  await expect(overflow).toHaveCount(0, { timeout: 15_000 })
  await ready(page)

  const keep = page.getByRole('button', { name: /^Keep it/ })
  const waiting = await keep.count()
  expect(waiting).toBeGreaterThan(0)
  for (let left = waiting; left > 0; left -= 1) {
    await keep.first().press('Enter')
    await expect(keep).toHaveCount(left - 1, { timeout: 15_000 })
  }
  await page.getByText(`Accepted (${waiting})`).click()
  await capture(page, 'check-accepted')
})

test('the check says that it is working, or that it failed', async ({ desk }) => {
  const { page } = desk
  await desk.open({ name: 'check', check: { warnings: null, failed: false, busy: true } })
  await expect(page.getByText('Checking your book')).toBeVisible()
  await capture(page, 'check-working')
  const failed = { warnings: null, failed: true, busy: false }
  await page.evaluate((check) => screens.show({ name: 'check', check }), failed)
  await expect(page.getByText('The check couldn’t finish.')).toBeVisible()
  await capture(page, 'check-failed')
  const many = Array.from({ length: 400 }, (_, index): Warning => ({
    id: newId(),
    check: 'CHK-6',
    level: 'warning',
    tone: 'warn',
    blocks: null,
    pageId: newId(),
    objectId: null,
    place: `Page ${index + 1}`,
    message: 'This photo may look a little soft in print (180 DPI).',
    fixes: [],
    help: null,
    state: '180',
    accepted: false,
  }))
  const full = { warnings: many, failed: false, busy: false }
  await page.evaluate((check) => screens.show({ name: 'check', check }), full)
  await expect(page.getByText('400 warnings')).toBeVisible()
  await capture(page, 'check-full')
})

test.describe('at 200% scaling', () => {
  test.use({ scale: 2 })
  test('every screen fits its window', async ({ desk }) => {
    const { page } = desk
    await desk.open({ name: 'check' }, { change: breakBook })
    await ready(page)
    await capture(page, 'check-problems')
    for (const name of ['export', 'printer', 'home', 'preview'] as const) {
      await page.evaluate((screen) => screens.show({ name: screen }), name)
      const box = await page.getByRole('dialog').boundingBox()
      const { width, height } = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
      }))
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.y).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
      expect(box!.y + box!.height).toBeLessThanOrEqual(height)
      if (name === 'preview') await expect(page.getByRole('status')).toHaveText('Front cover')
      await capture(page, name)
    }
  })
})
