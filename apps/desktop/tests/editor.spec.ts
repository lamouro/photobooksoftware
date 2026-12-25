import { expect } from '@playwright/test'
import { frameOn, test } from './editor/desk.ts'
import { togglePrecise } from './reach.ts'

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the editor in ${colorScheme}`, async ({ desk }) => {
    const { page } = desk
    await page.emulateMedia({ colorScheme })
    await desk.open(({ book, photoIds }) => [
      ...frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 220, height: 160 }),
      ...frameOn(book, photoIds[2]!, { x: 300, y: 60, width: 200, height: 300 }),
      ...frameOn(book, null, { x: 60, y: 260, width: 220, height: 100 }),
      ...frameOn(book, photoIds[1]!, { x: 40, y: 200, width: 480, height: 360 }, 2),
    ])
    await page.screenshot({ path: `dist/screens/editor-${colorScheme}.png` })
    await togglePrecise(page)
    await page.getByRole('button', { name: /Photo 1 of 4/ }).focus()
    await page.waitForTimeout(200)
    await page.screenshot({ path: `dist/screens/editor-precise-${colorScheme}.png` })
    expect(await page.getByRole('application').locator('canvas').count()).toBe(2)
    const panel = page.locator('.settings-panel')
    expect(await panel.evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0)
    await panel.evaluate((each) => each.scrollTo(0, each.scrollHeight))
    await page.waitForTimeout(100)
    await page.screenshot({ path: `dist/screens/editor-layers-${colorScheme}.png` })
  })
}
