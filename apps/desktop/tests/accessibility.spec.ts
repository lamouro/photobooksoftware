import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { AxeResults } from 'axe-core'
import { expect, type Locator, type Page } from '@playwright/test'
import { newWindow, type Started, test } from './app.ts'
import { helpText } from '../src/renderer/help/text.ts'
import { choose } from './reach.ts'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const slow = { timeout: 60_000 }

type Checker = { run: (options: object) => Promise<AxeResults> }

const lineOf = (tab: Locator) =>
  tab.evaluate((element) => getComputedStyle(element).borderBottomColor)

const smallTargets = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, select, [role=tab], [role=option]')]
      .filter((control) => control.checkVisibility({ visibilityProperty: true }))
      .map((control) => {
        const { width, height } = control.getBoundingClientRect()
        const around = getComputedStyle(control, '::before')
        const wide = Math.max(width, parseFloat(around.width) || 0)
        return { control, box: { width: wide, height } }
      })
      .filter(({ box }) => box.width && (box.width < 23.9 || box.height < 23.9))
      .map(
        ({ control, box }) =>
          `${(control.ariaLabel ?? control.textContent).slice(0, 40)}: ${box.width.toFixed(0)} by ${box.height.toFixed(0)}`,
      ),
  )

async function problemsOn(page: Page, screen: string): Promise<string[]> {
  if (!(await page.evaluate(() => 'axe' in globalThis))) await page.evaluate(axe)
  const found: string[] = []
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.waitForTimeout(250)
    const { violations } = await page.evaluate(() =>
      (globalThis as unknown as { axe: Checker }).axe.run({
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
        resultTypes: ['violations'],
      }),
    )
    found.push(
      ...violations.flatMap(({ id, nodes }) =>
        nodes.map(
          ({ html, any }) =>
            `${screen}, ${colorScheme}: ${id}: ${html.slice(0, 140)} ${any[0]?.message.slice(0, 160) ?? ''}`,
        ),
      ),
    )
  }
  await page.emulateMedia({ colorScheme: null, reducedMotion: null })
  return [...found, ...(await smallTargets(page)).map((small) => `${screen}: small: ${small}`)]
}

const openSample = async ({ app, home }: Started) => {
  const page = await newWindow(app, () =>
    home.getByRole('button', { name: 'Try the sample book' }).click(),
  )
  await expect(page.getByRole('application')).toBeVisible()
  return page
}

test('every screen passes the automatic checks in both themes', async ({ started }) => {
  test.setTimeout(300_000)
  const { app, home } = started
  const problems: string[] = []
  const look = async (page: Page, screen: string) => {
    problems.push(...(await problemsOn(page, screen)))
  }

  await expect(home.getByRole('button', { name: 'Try the sample book' })).toBeVisible()
  await look(home, 'Home, empty')
  await home.getByRole('button', { name: 'New book' }).first().click()
  await look(home, 'New book')
  await home.getByRole('button', { name: 'Duplicate' }).click()
  await home.getByRole('button', { name: 'Printer measurements' }).click()
  await look(home, 'Printer measurements')
  await home.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await home.getByRole('button', { name: 'Back' }).click()
  await home.getByRole('link', { name: 'Settings' }).click()
  const sections = home.getByRole('navigation').getByRole('button')
  for (const name of await sections.allTextContents()) {
    await sections.filter({ hasText: new RegExp(`^${name}$`) }).click()
    await look(home, `Settings, ${name}`)
  }
  await home.getByRole('link', { name: 'Home' }).click()

  const help = await newWindow(app, () => home.getByRole('link', { name: 'Help' }).click())
  await look(help, 'Help')
  await help.getByRole('button', { name: 'Printer measurements' }).click()
  await look(help, 'Help, a guide')
  await help.getByRole('button', { name: 'Keyboard shortcuts' }).click()
  await look(help, 'Help, shortcuts')

  const page = await openSample(started)
  await look(page, 'Tour')
  await page.getByRole('button', { name: helpText.end }).click()
  await expect(page.getByRole('option', { name: /jpg/ }).first()).toBeVisible(slow)
  for (const name of await page.getByRole('tab').allTextContents()) {
    await page.getByRole('tab', { name, exact: true }).click()
    await look(page, `Editor, ${name}`)
  }
  await page.getByRole('tab', { name: 'Photos' }).click()
  await page.getByRole('option', { name: /jpg/ }).first().click()
  await look(page, 'Editor, a photo in the library')
  await page.getByRole('button', { name: 'Pages 2 and 3', exact: true }).click()
  const items = page.getByRole('list', { name: 'On this page' }).getByRole('button')
  for (const kind of [/^Photo/, /^Text/]) {
    await items.filter({ hasText: kind }).first().focus()
    await look(page, `Editor, ${kind.source.slice(1)}`)
  }
  await items
    .filter({ hasText: /^Photo/ })
    .first()
    .focus()
  await page.keyboard.press('Enter')
  await look(page, 'Crop')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  await look(page, 'Cover')
  await page.keyboard.press('Control+f')
  await look(page, 'Find')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Auto-sort', exact: true }).click()
  await look(page, 'Auto-sort')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByText(/Every warning is accepted|note/).first()).toBeVisible(slow)
  await look(page, 'Check')
  await page.getByRole('button', { name: 'Close the check' }).click()
  await page.keyboard.press('F5')
  await look(page, 'Preview')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+e')
  await expect(page.getByText(/^Makes pages.pdf/)).toBeVisible(slow)
  await look(page, 'Export')
  await page.keyboard.press('Escape')
  for (const name of [
    'Send to a printer',
    'Print at home',
    'Check a PDF',
    'Restore a backup',
    'Compact this book',
  ]) {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    if (name === 'Send to a printer') await look(page, 'More menu')
    await page.getByRole('menuitem', { name }).click()
    await look(page, name)
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('F1')
  await look(page, 'Shortcuts')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Photos' }).click()
  await choose(page, 'Other ways to add', 'Add from a phone')
  await look(page, 'Phone, before')
  await page.getByRole('button', { name: 'Show the code' }).click()
  await look(page, 'Phone, code')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await home.bringToFront()
  await look(home, 'Home, with a book')
  expect([...new Set(problems)]).toEqual([])
})

test('Windows contrast colors keep every control and its focus visible', async ({ started }) => {
  const page = await openSample(started)
  await page.getByRole('button', { name: helpText.end }).click()
  await page.emulateMedia({ forcedColors: 'active' })
  await page.getByRole('tab', { name: 'Photos' }).focus()
  await page.keyboard.press('Tab')
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'dist/screens/contrast.png' })
  expect(await lineOf(page.getByRole('tab', { name: 'Photos' }))).not.toBe(
    await lineOf(page.getByRole('tab', { name: 'Layouts' })),
  )
  const seen = await page.evaluate(() => {
    const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!)
    const button = getComputedStyle(document.querySelector('.button')!)
    return { outlineStyle, outlineWidth, border: button.borderStyle }
  })
  expect(seen).toMatchObject({ outlineStyle: 'solid', border: 'solid' })
  expect(parseFloat(seen.outlineWidth)).toBeGreaterThanOrEqual(2)
})

test('nothing is cut off at 150% in the smallest window', async ({ started }) => {
  const { app, home } = started
  await home.evaluate(() => window.settings.change({ interfaceSize: 1.5 }))
  const page = await openSample(started)
  await page.getByRole('button', { name: helpText.end }).click()
  const shell = await app.browserWindow(page)
  await shell.evaluate((shown) => shown.setBounds({ width: 1100, height: 700 }))
  await page.waitForTimeout(800)
  const png = await shell.evaluate(async ({ webContents }) => {
    const picture = await webContents.capturePage()
    return picture.toPNG().toString('base64')
  })
  writeFileSync('dist/screens/editor-150.png', Buffer.from(png, 'base64'))
  const cut = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('header button, footer button, [role=tab]')]
      .filter((control) => {
        const { left, right, top, bottom } = control.getBoundingClientRect()
        return left < 0 || top < 0 || right > innerWidth + 1 || bottom > innerHeight + 1
      })
      .map((control) => control.ariaLabel ?? control.textContent),
  )
  expect(cut).toEqual([])
})
