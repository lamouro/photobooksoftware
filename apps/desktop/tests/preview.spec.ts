import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import sharp from 'sharp'
import { capture, test } from './check/desk.ts'

const place = (page: Page) => page.getByRole('status')
const drawn = async (page: Page, words: string) => {
  await expect(place(page)).toHaveText(words)
  await expect(page.locator('.preview-stage')).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByRole('img', { name: words })).toBeVisible()
  await expect(page.locator('.preview-half')).toHaveCount(0)
}

test('the preview goes through the whole book by keyboard', async ({ desk }) => {
  const { app, page } = desk
  await desk.open({ name: 'preview' })
  await drawn(page, 'Front cover')
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen()),
    )
    .toBe(true)
  await capture(page, 'preview-front')
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Page 1 of 20')
  await capture(page, 'preview-first-page')
  await page.keyboard.press('PageDown')
  await drawn(page, 'Pages 2 and 3 of 20')
  await capture(page, 'preview-spread')
  await page.keyboard.press('ArrowLeft')
  await drawn(page, 'Page 1 of 20')
  await page.keyboard.press('End')
  await drawn(page, 'Back cover')
  await expect(page.getByRole('button', { name: 'Next pages' })).toBeDisabled()
  await capture(page, 'preview-back')
  await page.keyboard.press('Home')
  await drawn(page, 'Front cover')
  await page.getByRole('slider', { name: 'Pages' }).focus()
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Page 1 of 20')
  await page.getByRole('button', { name: 'Show the whole cover' }).click()
  await drawn(page, 'Whole cover: back, spine and front')
  await capture(page, 'preview-whole-cover')
  await page.keyboard.press('Escape')
  await expect(page.getByText('Closed')).toBeVisible()
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen()),
    )
    .toBe(false)
})

test('print colors change the picture and say that they are a guess', async ({ desk }) => {
  const { page } = desk
  await desk.open({ name: 'preview' })
  await drawn(page, 'Front cover')
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Page 1 of 20')
  const canvas = page.getByRole('img')
  const before = await canvas.screenshot()
  await page.getByRole('switch', { name: 'Print colors' }).press('Space')
  await expect(page.getByText('A guess at the printed colors')).toBeVisible()
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)
  await capture(page, 'preview-print-colors')
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Pages 2 and 3 of 20')
})

test('nothing moves when the system asks for less motion', async ({ desk }) => {
  const { page } = desk
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await desk.open({ name: 'preview' })
  await drawn(page, 'Front cover')
  await page.evaluate(() => {
    Object.assign(globalThis, { moved: 0 })
    new MutationObserver(() => {
      if (document.querySelector('.preview-half')) Object.assign(globalThis, { moved: 1 })
    }).observe(document.body, { childList: true, subtree: true })
  })
  const moved = () => page.evaluate(() => (globalThis as { moved?: number }).moved)
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Page 1 of 20')
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Pages 2 and 3 of 20')
  expect(await moved()).toBe(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.keyboard.press('ArrowRight')
  await drawn(page, 'Pages 4 and 5 of 20')
  await expect.poll(moved).toBe(1)
})

test('the preview matches the exported pages', async ({ desk }) => {
  const { page, documents } = desk
  const id = await desk.open({ name: 'preview' })
  const reply = await page.evaluate(
    (sessionId) =>
      window.exporting.start(sessionId, {
        kind: 'pictures',
        range: { from: 2, to: 3 },
        spreads: true,
        format: 'png',
        density: 100,
      }),
    id,
  )
  if (reply.kind !== 'done') throw new Error('Not exported')
  await page.evaluate(() => harness.show({ name: 'none' }))
  await page.evaluate(() =>
    harness.show({ name: 'preview', startPageId: harness.book().pages[1]!.id }),
  )
  await drawn(page, 'Pages 2 and 3 of 20')
  const shown = await page
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const size = { width: 400, height: 250, fit: 'fill' as const }
  const pixels = (picture: string | Buffer) =>
    sharp(picture).flatten({ background: 'white' }).resize(size).removeAlpha().raw().toBuffer()
  const [screen, exported] = await Promise.all([
    pixels(Buffer.from(shown.split(',')[1] ?? '', 'base64')),
    pixels(join(documents, 'Trip exports', ...reply.names, 'Pages 02-03.png')),
  ])
  const different = screen.filter((value, at) => Math.abs(value - (exported[at] ?? 0)) > 32)
  expect(different.length / screen.length).toBeLessThan(0.01)
})
