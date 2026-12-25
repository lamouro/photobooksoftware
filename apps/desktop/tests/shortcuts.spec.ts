import { expect, type Page } from '@playwright/test'
import { shortcuts } from '../src/renderer/help/shortcuts.ts'
import { helpText } from '../src/renderer/help/text.ts'
import { capture, newWindow, test } from './app.ts'
import { choose } from './reach.ts'

test('every shortcut in the list works', async ({ started: { app, home } }) => {
  test.setTimeout(180_000)
  const page = await newWindow(app, () =>
    home.getByRole('button', { name: 'Try the sample book' }).click(),
  )
  await page.getByRole('button', { name: helpText.end }).click()
  const { keyboard } = page
  const canvas = page.getByRole('application')
  const items = page.getByRole('list', { name: 'On this page' }).getByRole('button')
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const dialog = page.getByRole('dialog')
  const zoom = page.getByRole('button', { name: /^Zoom \d+%$/ })
  const undo = async (steps = 1) => {
    for (let step = 0; step < steps; step += 1) await keyboard.press('Control+z')
  }
  const openPages = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const at = (index = 0) => items.nth(index).getAttribute('aria-pressed')
  const select = async (index = 0) => {
    await canvas.focus()
    await items.nth(index).focus()
    await expect.poll(() => at(index)).toBe('true')
  }
  const lastStep = async () => {
    await choose(page, 'More', 'History')
    const name = await page.getByRole('menu').last().getByRole('menuitem').first().textContent()
    await keyboard.press('Escape')
    await keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    return name ?? ''
  }
  const does = async (step: string, keys: string) => {
    await keyboard.press(keys)
    expect(await lastStep()).toContain(step)
  }
  const pressed = async (name: string) => {
    await page.getByRole('button', { name: 'View', exact: true }).click()
    const isOn = await page.getByRole('menuitemcheckbox', { name }).getAttribute('aria-checked')
    await keyboard.press('Escape')
    return isOn
  }
  const turns = async (name: string, keys: string) => {
    const before = await pressed(name)
    await keyboard.press(keys)
    await expect.poll(() => pressed(name)).not.toBe(before)
    await keyboard.press(keys)
    await expect.poll(() => pressed(name)).toBe(before)
  }

  const styled = async (name: string, keys: string) => {
    const look = button(new RegExp(`^${name} \\(`))
    await canvas.focus()
    await keyboard.press('t')
    await keyboard.insertText('Words')
    await keyboard.press('Control+a')
    await expect(look).toHaveAttribute('aria-pressed', 'false')
    await keyboard.press(keys)
    await expect(look).toHaveAttribute('aria-pressed', 'true')
    await keyboard.press('Escape')
    await undo(3)
  }
  const firstPhoto = () =>
    page
      .getByRole('option', { name: /jpg/ })
      .first()
      .click({ modifiers: ['Control'] })

  const works: Record<string, () => Promise<unknown>> = {
    'Ctrl+N': async () => {
      await keyboard.press('Control+n')
      await expect(home.getByRole('heading', { name: 'New book' })).toBeVisible()
    },
    'Ctrl+O': async () => {
      await app.evaluate(({ dialog: ask }) => {
        ask.showOpenDialog = () => {
          Object.assign(globalThis, { wasAsked: true })
          return Promise.resolve({ canceled: true, filePaths: [] })
        }
      })
      await keyboard.press('Control+o')
      await expect.poll(() => app.evaluate(() => 'wasAsked' in globalThis)).toBe(true)
    },
    F5: async () => {
      await keyboard.press('F5')
      await expect(page.getByRole('dialog', { name: 'Preview' })).toBeVisible()
      await keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    },
    'Ctrl+E': async () => {
      await keyboard.press('Control+e')
      await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible()
      await keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    },
    F1: async () => {
      await keyboard.press('F1')
      await expect(page.getByRole('dialog', { name: helpText.shortcuts })).toBeVisible()
      await capture(page, 'shortcuts')
      await keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    },
    'Ctrl+Z': async () => {
      await does('Add photo frame', 'p')
      const count = await items.count()
      await keyboard.press('Control+z')
      await expect(items).toHaveCount(count - 1)
    },
    'Ctrl+Y': async () => {
      const count = await items.count()
      await keyboard.press('Control+y')
      await expect(items).toHaveCount(count + 1)
      await undo()
    },
    'Ctrl+C': async () => {
      await select()
      await keyboard.press('Control+c')
      const count = await items.count()
      await page.keyboard.press('Control+v')
      await expect.poll(() => items.count()).toBeGreaterThan(count)
      await undo()
    },
    'Ctrl+X': async () => {
      await select()
      const count = await items.count()
      await keyboard.press('Control+x')
      await expect.poll(() => items.count()).toBeLessThan(count)
      await undo()
    },
    'Ctrl+V': async () => {
      const count = await items.count()
      await keyboard.press('Control+v')
      await expect.poll(() => items.count()).toBeGreaterThan(count)
      await undo()
    },
    'Ctrl+Shift+V': async () => {
      const count = await items.count()
      await keyboard.press('Control+Shift+v')
      await expect.poll(() => items.count()).toBeGreaterThan(count)
      await undo()
    },
    'Ctrl+D': async () => {
      await select()
      await does('Duplicate', 'Control+d')
      await undo()
    },
    Delete: async () => {
      await select()
      await does('Delete', 'Delete')
      await undo()
    },
    'Ctrl+A': async () => {
      await keyboard.press('Control+a')
      await expect
        .poll(() => items.evaluateAll((all) => all.every((each) => each.ariaPressed === 'true')))
        .toBe(true)
    },
    'Ctrl+F': async () => {
      await keyboard.press('Control+f')
      await expect(page.getByLabel('Find', { exact: true })).toBeVisible()
      await page.getByLabel('Find', { exact: true }).focus()
      await keyboard.press('Escape')
      await expect(page.getByLabel('Find', { exact: true })).toHaveCount(0)
    },
    Esc: async () => {
      await select()
      await canvas.focus()
      await keyboard.press('Enter')
      await expect(button('Accept crop')).toBeVisible()
      await keyboard.press('Escape')
      await expect(button('Accept crop')).toHaveCount(0)
    },
    'Ctrl+B': () => styled('Bold', 'Control+b'),
    'Ctrl+I': () => styled('Italic', 'Control+i'),
    'Ctrl+U': () => styled('Underline', 'Control+u'),
    'Shift+Enter': async () => {
      await canvas.focus()
      await keyboard.press('t')
      await keyboard.insertText('One')
      await keyboard.press('Shift+Enter')
      await keyboard.insertText('two')
      await keyboard.press('Escape')
      const story = await page.evaluate(async () => {
        const { book } = (await window.books.current())!
        return Object.values(book.stories).at(-1)
      })
      expect(story?.paragraphs).toHaveLength(1)
      await undo(2)
    },
    Space: async () => {
      await firstPhoto()
      await keyboard.press('Space')
      await expect(dialog.getByRole('button', { name: 'Next photo' })).toBeVisible()
      await keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    },
    F: async () => {
      await firstPhoto()
      await does('Favorite', 'f')
      await undo()
    },
    X: async () => {
      await firstPhoto()
      await does('Hide', 'x')
      await undo()
    },
    '0 to 5': async () => {
      await firstPhoto()
      await does('Rating', '4')
      await undo()
    },
    Arrows: async () => {
      await select()
      await does('Move', 'ArrowRight')
      await undo()
    },
    'Shift+Arrows': async () => {
      await select()
      await does('Move', 'Shift+ArrowDown')
      await undo()
    },
    Enter: async () => {
      await select()
      await keyboard.press('Enter')
      await expect(button('Accept crop')).toBeVisible()
      await keyboard.press('Enter')
      await expect(button('Accept crop')).toHaveCount(0)
    },
    'Ctrl+G': async () => {
      await keyboard.press('Control+a')
      await does('Group', 'Control+g')
    },
    'Ctrl+Shift+G': async () => {
      await does('Ungroup', 'Control+Shift+g')
      await undo(2)
    },
    'Ctrl+]': async () => {
      await select()
      await does('Change order', 'Control+]')
    },
    'Ctrl+[': async () => {
      await does('Change order', 'Control+[')
      await undo(2)
    },
    'Ctrl+L': async () => {
      await select()
      await does('Lock', 'Control+l')
      await undo()
    },
    T: async () => {
      await canvas.focus()
      await does('Add text', 't')
      await keyboard.press('Escape')
      await undo()
    },
    P: async () => {
      await canvas.focus()
      await does('Add photo frame', 'p')
      await undo()
    },
    'Page Up': async () => {
      await keyboard.press('PageUp')
      await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      )
    },
    'Page Down': async () => {
      await keyboard.press('PageDown')
      await expect(
        page.getByRole('button', { name: 'Pages 2 and 3', exact: true }),
      ).toHaveAttribute('aria-current', 'page')
    },
    'Ctrl+wheel': async () => {
      const before = await zoom.textContent()
      await canvas.hover()
      await keyboard.down('Control')
      await page.mouse.wheel(0, -240)
      await keyboard.up('Control')
      await expect(zoom).not.toHaveText(before ?? '')
    },
    'Space+drag': () => moved(page),
    'Ctrl+1': async () => {
      await keyboard.press('Control+1')
      await expect(zoom).toHaveText('100%')
    },
    'Ctrl+0': async () => {
      await keyboard.press('Control+0')
      await expect(zoom).not.toHaveText('100%')
    },
    W: () => turns('Trimmed view (W)', 'w'),
    'Ctrl+;': () => turns('Guides (Ctrl+;)', 'Control+;'),
    'Ctrl+\\': async () => {
      const panel = page.getByRole('tabpanel', { name: 'Photos' })
      await keyboard.press('Control+\\')
      await expect(panel).toHaveCount(0)
      await keyboard.press('Control+\\')
      await expect(panel).toHaveCount(1)
    },
  }

  async function moved({ mouse }: Page) {
    const before = await canvas.screenshot()
    await canvas.hover()
    await keyboard.down('Space')
    await mouse.down()
    await mouse.move(500, 300, { steps: 4 })
    await mouse.up()
    await keyboard.up('Space')
    await mouse.move(5, 5)
    expect((await canvas.screenshot()).equals(before)).toBe(false)
  }

  const listed = Object.values(shortcuts).flatMap((rows) => rows.map(({ keys }) => keys))
  expect(Object.keys(works).toSorted()).toEqual(listed.toSorted())
  await openPages('Pages 2 and 3')
  await canvas.focus()
  for (const [keys, work] of Object.entries(works)) {
    await test.step(keys, work)
  }
})
