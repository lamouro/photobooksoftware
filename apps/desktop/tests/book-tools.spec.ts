import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import {
  answerDialogs,
  bookPath,
  capture,
  closeWindow,
  fitsWindow,
  makeInWindow,
  newWindow,
  shoot,
  test,
} from './app.ts'

const slow = { timeout: 90_000 }
const inDialog = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true })

async function chooseFile(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name }).click()
}

test('the File menu compacts, copies, prints and restores', async ({ started }, info) => {
  test.setTimeout(180_000)
  const { app } = started
  const page = await makeInWindow(started, 'Trip')
  await answerDialogs(app, await shoot(info.outputPath('camera'), 1))
  await page.getByRole('button', { name: 'Add photos' }).last().click()
  const photo = page.getByRole('option', { name: 'IMG_1.jpg' })
  await photo.dragTo(page.getByRole('application'))
  await expect(photo.getByRole('button', { name: /^Used 1 time/ })).toBeVisible()
  await expect(page).toHaveTitle('Trip – Saved')
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await capture(page, 'book-file-menu')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await chooseFile(page, 'Compact this book')
  await capture(page, 'book-compact')
  await inDialog(page, 'Compact').click()
  await expect(page.getByText(/^The book file was already compact\./)).toBeVisible(slow)
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeDisabled()
  await expect(photo).toHaveCount(1)
  await capture(page, 'book-compacted')
  const window = await app.browserWindow(page)
  await window.evaluate((open) => open.setSize(...(open.getMinimumSize() as [number, number])))
  await expect.poll(() => fitsWindow(page)).toBe(true)
  await capture(page, 'book-smallest')

  await chooseFile(page, 'Print at home')
  await expect(inDialog(page, 'Print')).toBeEnabled()
  await capture(page, 'book-print-at-home')
  await inDialog(page, 'Close').click()

  await chooseFile(page, 'Save a complete copy')
  await expect(page.getByRole('radio', { name: 'Move to another PC' })).toBeChecked()
  await inDialog(page, 'Export').click()
  await expect(page.getByRole('dialog')).toContainText('Your complete copy is ready.', slow)
  const copies = readdirSync(info.outputPath('documents', 'Photo Books', 'Trip exports'))
  expect(copies.filter((name) => name.endsWith('.pbook'))).toHaveLength(1)
  await inDialog(page, 'Close').click()

  await chooseFile(page, 'Restore a backup')
  await expect(page.getByRole('dialog').getByRole('radio').first()).toBeChecked()
  await capture(page, 'book-backups')
  const restored = await newWindow(app, () => inDialog(page, 'Open this backup').click())
  await expect(restored).toHaveTitle(/Trip.*Saved$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await closeWindow(app, restored)

  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('books:restore')
    ipcMain.handle('books:restore', () => ({ opened: false, reason: 'full' }))
  })
  await chooseFile(page, 'Restore a backup')
  await inDialog(page, 'Open this backup').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    'There’s no space left on this drive, so the backup can’t be opened.',
  )
  await capture(page, 'book-backup-refused')
  await inDialog(page, 'Cancel').click()
  await closeWindow(app, page)
})

for (const waits of [false, true]) {
  test(`closing during an export can ${waits ? 'wait' : 'cancel'}`, async ({ started }, info) => {
    test.setTimeout(180_000)
    const { app, home } = started
    const page = await makeInWindow(started, 'Trip')
    const folder = join(info.outputPath('documents', 'Photo Books'), 'Trip exports')
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByText('Pictures', { exact: true }).click()
    await inDialog(page, 'Export').click()
    await expect(page.getByRole('progressbar')).toBeVisible()
    const window = await app.browserWindow(page)
    await window.evaluate((open) => open.close())
    await expect(page.getByText('The files aren’t finished yet')).toBeVisible()
    if (waits) await capture(page, 'export-closing')
    await Promise.all([
      page.waitForEvent('close', slow),
      inDialog(page, waits ? 'Wait, then close' : 'Cancel and close').click(),
    ])
    if (waits) expect(readdirSync(folder, { recursive: true }).length).toBeGreaterThanOrEqual(20)
    else expect(existsSync(folder)).toBe(false)
    expect(existsSync(bookPath(info, 'Trip'))).toBe(true)
    await expect(home.getByRole('button', { name: /^Trip Trip/ })).toBeVisible()
  })
}
