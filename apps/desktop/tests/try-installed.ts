import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { inspect } from '../../../packages/export/tests/inspector.ts'
import { capture, dropFiles } from './app.ts'

const [address = ''] = process.argv.slice(2)
const heic = resolve('packages/photos/samples/1600x1200-turn6-8bit-srgb.heic')
const slow = { timeout: 90_000 }
const sizes = {
  'Exported page width': '8.125',
  'Exported page height': '10.25',
  'Exported cover width': '16.5',
  'Exported cover height': '10.25',
  'Spine width': '0.25',
}

const browser = await chromium.connectOverCDP(address, { isLocal: true })
const [context] = browser.contexts()
const [home] = context?.pages() ?? []
if (!context || !home) throw new Error('The app has no window')

await home.getByRole('button', { name: 'New book' }).first().click()
await home.getByLabel('Title').fill('Installed')
await home.getByRole('radio', { name: /8 × 10/ }).check()
await home.getByRole('radio', { name: /Blank pages/ }).check()
const [page] = await Promise.all([
  context.waitForEvent('page', slow),
  home.getByRole('button', { name: 'Create book' }).click(),
])
await expect(page).toHaveTitle('Installed – Saved', slow)

const canvas = page.getByRole('application')
await expect(canvas).toBeVisible()
const box = await canvas.boundingBox()
await dropFiles(page, canvas, [heic], { x: (box?.width ?? 0) * 0.75, y: (box?.height ?? 0) / 2 })
await expect(page.getByRole('listbox', { name: '1 photo', exact: true })).toBeVisible(slow)
await expect(page.getByRole('list', { name: 'On this page' }).getByRole('button')).toHaveCount(
  1,
  slow,
)
await expect(page).toHaveTitle('Installed – Saved', slow)
await capture(page, 'installed-1-photo')

await page.getByRole('button', { name: 'Check', exact: true }).click()
await page
  .getByRole('complementary', { name: 'Book check' })
  .getByRole('button', { name: /^Enter new size/ })
  .first()
  .click(slow)
for (const [label, size] of Object.entries(sizes)) await page.getByLabel(label).fill(size)
const dialog = page.getByRole('dialog')
await dialog.getByRole('button', { name: 'Save measurements' }).click()
await expect(dialog).toHaveCount(0)
await page.keyboard.press('Control+e')
await dialog.getByRole('button', { name: 'Export' }).click()
await expect(dialog).toContainText('Your book is ready to send to a printer.', slow)
await capture(page, 'installed-2-exported')

const { booksFolder } = await home.evaluate(() => window.settings.read())
const folder = join(booksFolder, 'Installed exports')
expect(readdirSync(folder).toSorted()).toEqual(['cover.pdf', 'order-notes.txt', 'pages.pdf'])
const { pages, suspicious } = await inspect(join(folder, 'pages.pdf'))
expect(pages).toHaveLength(20)
expect(pages.flatMap(({ images }) => images)).toHaveLength(1)
expect(suspicious).toEqual([])
await dialog.getByRole('button', { name: 'Close' }).click()
await page.close()
await browser.close()
