import type { Page } from '@playwright/test'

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
