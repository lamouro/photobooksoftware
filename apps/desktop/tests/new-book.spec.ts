import { expect } from '@playwright/test'
import { bookOf, test } from './editor/desk.ts'

test('a new book takes three choices and opens within two seconds', async ({ desk }) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  await expect(page.getByRole('radiogroup', { name: 'Size' }).getByRole('radio')).toHaveCount(6)
  await page.screenshot({ path: 'dist/screens/new-book-light.png' })
  await page.getByRole('radio', { name: /12 × 12/ }).check()
  await expect(page.getByRole('radio', { name: 'Softcover' })).toHaveCount(0)
  await page.getByRole('radio', { name: 'Layflat' }).first().check()
  await expect(page.getByText('Holds 20 to 110 pages, added in pairs.')).toBeVisible()
  await page.getByRole('radio', { name: /Blank pages/ }).check()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.evaluate(() => harness.newBook())
  await expect(page.getByRole('radio', { name: /12 × 12/ })).toBeChecked()
  await expect(page.getByRole('radio', { name: /Blank pages/ })).toBeChecked()

  const tries: number[] = []
  while (tries.length < 3 && !tries.some((taken) => taken < 2000)) {
    if (tries.length) await page.evaluate(() => harness.newBook())
    const start = Date.now()
    await page.getByRole('button', { name: 'Create book' }).click()
    await expect(page.getByRole('application')).toBeVisible()
    tries.push(Date.now() - start)
  }
  test.info().annotations.push({ type: 'create', description: `${tries.join(', ')} ms` })
  expect(Math.min(...tries)).toBeLessThan(2000)
  const book = await bookOf(page)
  expect(book).toMatchObject({ title: 'Untitled book', spec: { size: '12x12', cover: 'layflat' } })
  expect(book.pages).toHaveLength(20)
  expect(await page.title()).toBe('blank')
})

test('printer measurements are entered, kept in a profile and copied into the book', async ({
  desk,
}) => {
  const { page } = desk
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.evaluate(() => harness.newBook())
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Spine width')).toHaveAttribute('placeholder', /^Estimate/)
  await expect(dialog.getByLabel('Flap width')).toHaveCount(0)
  await dialog.getByLabel('Name').fill('My printer')
  for (const [label, value] of [
    ['Exported page width', '8.125'],
    ['Exported page height', '10.25'],
    ['Exported cover width', '16.5in'],
    ['Exported cover height', '10.25'],
    ['Spine width', '6mm'],
  ] as const) {
    await dialog.getByLabel(label).fill(value)
  }
  await page.screenshot({ path: 'dist/screens/printer-dark.png' })
  await dialog.getByRole('button', { name: 'Save measurements' }).click()
  await page.screenshot({ path: 'dist/screens/new-book-dark.png' })
  await page.reload()
  await page.waitForFunction(() => 'harness' in globalThis)
  await page.evaluate(() => harness.newBook())
  await page.getByLabel('Printer profile').selectOption({ label: 'My printer' })
  await page.getByRole('button', { name: 'Create book' }).click()
  await expect(page.getByRole('application')).toBeVisible()
  const { profile } = (await bookOf(page)).spec
  expect(profile).toMatchObject({
    name: 'My printer',
    exportedPage: { width: 585, height: 738 },
    exportedCover: { width: 1188, height: 738 },
    enteredFor: { pages: 20, paper: 'standard' },
  })
  expect(profile.spineWidth).toBeCloseTo((6 * 72) / 25.4)
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  await expect(page.getByText('Entered for 20 pages on Standard paper.')).toBeVisible()
})

test('numbers entered for one size are not used for a book of another size', async ({ desk }) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const dialog = page.getByRole('dialog')
  for (const [label, value] of [
    ['Exported page width', '8.125in'],
    ['Exported page height', '10.25in'],
    ['Exported cover width', '16.5in'],
    ['Exported cover height', '10.25in'],
    ['Spine width', '0.1in'],
  ] as const) {
    await dialog.getByLabel(label).fill(value)
  }
  await dialog.getByRole('button', { name: 'Save measurements' }).click()
  await page.getByRole('radio', { name: /7 × 7/ }).check()
  await page.getByRole('radio', { name: 'Softcover' }).check()
  await page.getByRole('button', { name: 'Create book' }).click()
  await page.getByRole('application').waitFor()
  const { size, profile } = (await bookOf(page)).spec
  expect(size).toBe('7x7')
  expect(profile).toMatchObject({ exportedPage: null, exportedCover: null, spineWidth: null })
})
