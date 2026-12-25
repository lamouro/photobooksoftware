import { expect } from '@playwright/test'
import { bookOf, test } from './editor/desk.ts'
import { openPageSettings } from './reach.ts'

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
  await openPageSettings(page)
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

test('numbers entered for other paper stay out of date until they are changed or confirmed', async ({
  desk,
}) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  const dialog = page.getByRole('dialog')
  const open = () => page.getByRole('button', { name: 'Printer measurements' }).click()
  const save = () => dialog.getByRole('button', { name: 'Save measurements' }).click()
  const old = dialog.getByText('The page count or paper has changed since these numbers')
  const confirm = dialog.getByRole('switch', { name: /^These numbers are right for 20 pages/ })
  await page.getByLabel('Printer profile').selectOption({ label: 'Generic print shop' })
  await open()
  await expect(confirm).toHaveCount(0)
  await dialog.getByLabel('Exported cover width').fill('999in')
  await expect(dialog.getByLabel('Exported cover width')).toHaveAttribute('aria-invalid', 'true')
  await dialog.getByLabel('Exported cover width').fill('16.5in')
  await dialog.getByLabel('Exported cover height').fill('10.25in')
  await dialog.getByLabel('Spine width').fill('0.1in')
  await save()
  await page.getByRole('radio', { name: 'Premium' }).check()
  await open()
  await expect(old).toBeVisible()
  await dialog.getByRole('switch', { name: 'Print crop marks' }).click()
  await save()
  await open()
  await expect(old).toBeVisible()
  await page.screenshot({ path: 'dist/screens/printer-out-of-date.png' })
  await confirm.click()
  await save()
  await open()
  await expect(dialog.getByText('Entered for 20 pages on Premium paper.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('radio', { name: 'Standard' }).check()
  await open()
  await expect(old).toBeVisible()
  await dialog.getByLabel('Spine width').fill('0.2in')
  await save()
  await open()
  await expect(dialog.getByText('Entered for 20 pages on Standard paper.')).toBeVisible()
})

test('crop marks are not offered for a book printer or a copy of its profile', async ({ desk }) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  const dialog = page.getByRole('dialog')
  const marks = async () => {
    await page.getByRole('button', { name: 'Printer measurements' }).click()
    const count = await dialog.getByRole('switch', { name: 'Print crop marks' }).count()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    return count
  }
  const profiles = page.getByLabel('Printer profile')
  await profiles.selectOption({ label: 'Blurb-style photo book' })
  expect(await marks()).toBe(0)
  await page.getByRole('button', { name: 'Duplicate' }).click()
  expect(await marks()).toBe(0)
  await profiles.selectOption({ label: 'Generic print shop' })
  expect(await marks()).toBe(1)
  await profiles.selectOption({ label: 'Home printer' })
  expect(await marks()).toBe(1)
})
