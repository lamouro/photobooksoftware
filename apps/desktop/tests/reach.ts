import type { Locator, Page } from '@playwright/test'

export async function choose(page: Page, menu: string, ...names: (string | RegExp)[]) {
  await page.getByRole('button', { name: menu, exact: true }).click()
  for (const name of names) {
    const item = page.getByRole('menuitem', { name })
    await item.or(page.getByRole('menuitemcheckbox', { name })).click()
  }
}

export const togglePrecise = (page: Page) => choose(page, 'View', 'Precise')

export const openPageSettings = (page: Page) =>
  page.getByRole('button', { name: 'Page settings' }).click()

export const toggleFlyout = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()

export async function dragSlowly(from: Locator, to: Locator, position: { x: number; y: number }) {
  const { mouse } = from.page()
  await from.hover()
  const box = (await from.boundingBox())!
  await mouse.down()
  await mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 10, { steps: 4 })
  await to.hover({ position, force: true })
  await to.hover({ position, force: true })
  await mouse.up()
}
