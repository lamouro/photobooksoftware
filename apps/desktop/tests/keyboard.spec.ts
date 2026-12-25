import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { answerDialogs, newWindow, shoot, test } from './app.ts'

const slow = { timeout: 90_000 }

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

const isFocused = (target: Locator) =>
  target.evaluateAll((all) => all.includes(document.activeElement as HTMLElement))

async function tabTo(page: Page, target: Locator, keys = 'Tab'): Promise<void> {
  for (let step = 0; step < 150; step += 1) {
    if (await isFocused(target)) return
    await page.keyboard.press(keys)
  }
  throw new Error(`Tab never reached ${target.toString()}`)
}

async function press(page: Page, target: Locator, key = 'Enter'): Promise<void> {
  await tabTo(page, target)
  await page.keyboard.press(key)
}

test('a whole book is made with the keyboard alone', async ({ started }, info) => {
  test.setTimeout(240_000)
  const { app, home } = started
  const photos = await shoot(info.outputPath('camera'), 6)
  await answerDialogs(app, photos)

  await expect(button(home, 'New book').first()).toBeVisible()
  await press(home, button(home, 'New book').first())
  await tabTo(home, home.getByRole('radio', { name: /8 × 10|10 × 8|7 × 7/ }))
  await home.keyboard.press('ArrowRight')
  await press(home, home.getByRole('textbox', { name: 'Title' }), 'Control+a')
  await home.keyboard.type('By hand')
  const starts = home.getByRole('radiogroup').last().getByRole('radio')
  await tabTo(home, starts)
  const blank = home.getByRole('radio', { name: /Blank pages/ })
  while (!(await blank.isChecked())) await home.keyboard.press('ArrowDown')
  await tabTo(home, button(home, 'Create book'))
  const page = await newWindow(app, () => home.keyboard.press('Enter'))
  const { keyboard } = page
  await expect(page).toHaveTitle('By hand – Saved')
  await expect(button(page, 'End the tour')).toBeVisible()
  await keyboard.press('Escape')
  await expect(button(page, 'End the tour')).toHaveCount(0)

  await press(page, button(page, 'Add photos'))
  const tiles = page.getByRole('option', { name: /IMG_/ })
  await expect(tiles).toHaveCount(6, slow)
  const items = page.getByRole('list', { name: 'On this page' }).getByRole('button')
  const place = async (index: number) => {
    await tabTo(page, page.getByRole('listbox'))
    await keyboard.press('Home')
    for (let step = 0; step < index; step += 1) await keyboard.press('ArrowRight')
    await expect(tiles.nth(index)).toHaveAttribute('aria-selected', 'true')
    await press(page, button(page, 'Place on this page'))
    await expect(items.filter({ hasText: /^Photo/ }).first()).toBeAttached()
  }
  const field = (name: string) => page.getByRole('textbox', { name, exact: true })
  await place(0)
  await press(page, button(page, 'View'))
  await tabTo(page, page.getByRole('menuitemcheckbox', { name: 'Precise' }), 'ArrowDown')
  await keyboard.press('Enter')

  const photo = items.filter({ hasText: /^Photo/ }).first()
  await tabTo(page, photo)
  await tabTo(page, field('X'))
  const across = await field('X').inputValue()
  await tabTo(page, photo, 'Shift+Tab')
  for (let step = 0; step < 5; step += 1) await keyboard.press('Shift+ArrowRight')
  await expect(field('X')).not.toHaveValue(across)
  await tabTo(page, field('Width'))
  await keyboard.press('Control+a')
  await keyboard.type('3')
  await keyboard.press('Enter')
  await expect(field('Width')).toHaveValue(/^3(\.0+)?( in)?$/)

  await tabTo(page, photo, 'Shift+Tab')
  await keyboard.press('Enter')
  await expect(button(page, 'Accept crop')).toBeVisible()
  await keyboard.press('+')
  await keyboard.press('ArrowLeft')
  await keyboard.press('Enter')
  await expect(button(page, 'Accept crop')).toHaveCount(0)

  await keyboard.press('t')
  await keyboard.type('Made without a mouse')
  await keyboard.press('Escape')
  await expect(items.filter({ hasText: 'Made without a mouse' })).toBeAttached()

  await keyboard.press('PageDown')
  await place(1)
  await press(page, button(page, 'Change pages'))
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  const later = page.getByRole('menuitem', { name: 'Move later' })
  await expect(later).toBeVisible()
  await tabTo(page, later, 'ArrowDown')
  await keyboard.press('Enter')
  await expect(
    page.getByRole('navigation', { name: 'Pages' }).locator('[aria-current]'),
  ).toHaveText(/4 and 5/)

  await keyboard.press('Control+e')
  await tabTo(
    page,
    page
      .getByRole('radio', { name: /Share or proof/ })
      .or(page.getByRole('radio', { checked: true })),
  )
  for (let step = 0; step < 4; step += 1) {
    if (await page.getByRole('radio', { name: /Share or proof/ }).isChecked()) break
    await keyboard.press('ArrowDown')
  }
  await press(page, page.getByRole('dialog').getByRole('button', { name: 'Export' }))
  await expect(page.getByText('Your PDF is ready to share.')).toBeVisible(slow)
  const made = info.outputPath('documents', 'Photo Books')
  expect(existsSync(join(made, 'By hand.pbook'))).toBe(true)
  expect(readdirSync(made, { recursive: true }).some((name) => String(name).endsWith('.pdf'))).toBe(
    true,
  )
})

test('Tab goes through the top bar, left panel, page, right panel and page strip in turn', async ({
  started: { app, home },
}) => {
  const page = await newWindow(app, () =>
    home.getByRole('button', { name: 'Try the sample book' }).click(),
  )
  await page.getByRole('button', { name: 'End the tour' }).click()
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  const order: string[] = []
  for (let step = 0; step < 120; step += 1) {
    await page.keyboard.press('Tab')
    const { area, plain } = await page.evaluate(() => {
      const focused = document.activeElement!
      const areas = {
        'top bar': '.top-bar',
        'left panel': '.panel',
        page: '.editor-center',
        'right panel': '.editor-side',
        strip: '.strip',
        'status bar': '.status-bar',
      }
      const [name = ''] =
        Object.entries(areas).find(([, selector]) => focused.closest(selector)) ?? []
      const ring = getComputedStyle(focused)
      const isHidden = focused.closest('.for-readers, .photo-grid:has(.photo-active)') !== null
      const isPlain = !isHidden && ring.outlineStyle === 'none'
      return { area: name, plain: isPlain ? focused.outerHTML.slice(0, 160) : '' }
    })
    expect(plain).toBe('')
    if (area && order.at(-1) !== area) order.push(area)
    if (area === 'status bar') break
  }
  expect(order).toEqual(['top bar', 'left panel', 'page', 'right panel', 'strip', 'status bar'])
})
