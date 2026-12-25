import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import {
  addObject,
  type Book,
  type Command,
  type FieldName,
  newId,
  type Run,
  spreadsOf,
  type TextBox,
} from '@photobook/core'
import { renameFont } from './fonts.ts'
import { at, bookOf, click, type Desk, drag, objects, test } from './editor/desk.ts'

const place = { x: 60, y: 80, width: 300, height: 120 }

function textBox(book: Book, runs: Run[][], box: Partial<TextBox> = {}, styleId = 'body') {
  const { commands } = addObject(book, spreadsOf(book)[1]!, 'text')
  return commands.map((command): Command => {
    if (command.type === 'putStories') {
      const paragraphs = runs.map((each) => ({ styleId, runs: each }))
      return { type: 'putStories', stories: [{ ...command.stories[0]!, paragraphs }] }
    }
    if (command.type !== 'addObjects') return command
    const objectsIn = command.objects.map((object) => ({ ...object, ...place, ...box }) as TextBox)
    return { ...command, pageId: book.pages[2]!.id, objects: objectsIn }
  })
}

const plain = (...lines: string[]): Run[][] => lines.map((text) => [{ text }])
const withText =
  (...lines: string[]) =>
  ({ book }: Desk) =>
    textBox(book, plain(...lines))

const boxOn = async (page: Page) =>
  (await objects(page)).find((object): object is TextBox => object.kind === 'text')!

async function story(page: Page) {
  const { storyId } = await boxOn(page)
  return (await bookOf(page)).stories[storyId]!
}
const written = async (page: Page) =>
  (await story(page)).paragraphs.map(({ runs }) =>
    runs.map((run) => ('text' in run ? run.text : `{${run.field}}`)).join(''),
  )
const steps = (page: Page) => page.evaluate(() => harness.steps())

async function open(page: Page, x = 340, y = 90) {
  await click(page, x, y)
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
}

async function pasteText(page: Page, parts: Record<string, string>) {
  await page.getByLabel('Text on the page').evaluate((area, given) => {
    const data = new DataTransfer()
    for (const [type, text] of Object.entries(given)) data.setData(type, text)
    area.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, parts)
}

test('TXT-1: typing on the page is one step for each burst', async ({ desk }) => {
  const { page } = await desk.open()
  await page.keyboard.press('t')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  await page.keyboard.type('Our summer')
  await page.keyboard.press('Enter')
  await page.keyboard.type('by the sea')
  expect(await written(page)).toEqual(['Our summer', 'by the sea'])
  expect((await steps(page)).names).toEqual(['Add text', 'Typing'])
  await page.waitForTimeout(1100)
  await page.keyboard.type('!')
  expect((await steps(page)).names).toEqual(['Add text', 'Typing', 'Typing'])
  await page.keyboard.press('Control+z')
  expect(await written(page)).toEqual(['Our summer', 'by the sea'])
  await page.keyboard.press('Control+z')
  expect(await written(page)).toEqual([''])
  await page.keyboard.press('Control+y')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Text on the page')).toHaveCount(0)
  await page.keyboard.press('Control+a')
  expect(await objects(page)).toHaveLength(1)
})

test('TXT-1: keys right after Enter reach the text and not the page', async ({ desk }) => {
  const { page } = await desk.open(withText('Chapter name'))
  await click(page, 340, 90)
  const label = await page.evaluate(async () => {
    const key = { key: 'Enter', bubbles: true, cancelable: true }
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', key))
    await Promise.resolve()
    await Promise.resolve()
    return document.activeElement?.getAttribute('aria-label')
  })
  expect(label).toBe('Text on the page')
})

test('TXT-1: a drag right after adding text draws its box', async ({ desk }) => {
  const { page } = await desk.open()
  await page.keyboard.press('t')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  await drag(page, [40, 20], [240, 80])
  const { x, y, width, height } = await boxOn(page)
  expect([x, y, width, height].map(Math.round)).toEqual([40, 20, 200, 60])
  await page.keyboard.type('Here')
  expect(await written(page)).toEqual(['Here'])
})

test('TXT-1: the mouse and the keyboard choose text', async ({ desk }) => {
  const { page } = await desk.open(withText('One two three', 'Second line'))
  await open(page)
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Control+Shift+ArrowRight')
  await page.keyboard.type('A ')
  expect(await written(page)).toEqual(['A two three', 'Second line'])
  await page.keyboard.press('End')
  await page.keyboard.press('Control+Backspace')
  expect((await written(page))[0]).toBe('A two ')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('x')
  expect(await written(page)).toEqual(['x'])
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await drag(page, [62, 88], [355, 88])
  await page.keyboard.press('Delete')
  expect(await written(page)).toEqual(['', 'Second line'])
  await click(page, 400, 400)
  await expect(page.getByLabel('Text on the page')).toHaveCount(0)
})

test('TXT-1: a double click chooses a word and a triple click a paragraph', async ({ desk }) => {
  const { page } = await desk.open(withText('Something else', 'Second'))
  await open(page)
  const { x, y } = await at(page, 75, 88)
  await page.mouse.dblclick(x, y)
  await page.keyboard.type('Nothing')
  expect(await written(page)).toEqual(['Nothing else', 'Second'])
  await page.waitForTimeout(600)
  await page.mouse.click(x, y, { clickCount: 3 })
  await page.keyboard.press('Backspace')
  expect(await written(page)).toEqual(['', 'Second'])
})

test('TXT-10: accents and other writing methods compose on the page', async ({ desk }) => {
  const { page } = await desk.open(withText('Caf'))
  await open(page)
  await page.keyboard.press('Control+End')
  const session = await page.context().newCDPSession(page)
  await session.send('Input.imeSetComposition', {
    text: '´',
    selectionStart: 1,
    selectionEnd: 1,
  })
  await expect(page.locator('.typing-composed')).toHaveCount(1)
  expect(await written(page)).toEqual(['Caf'])
  await session.send('Input.insertText', { text: 'é' })
  expect(await written(page)).toEqual(['Café'])
  await expect(page.locator('.typing-composed')).toHaveCount(0)
})

test('TXT-6: paste keeps bold and italic, or nothing with Shift', async ({ desk }) => {
  const { page } = await desk.open(withText(''))
  await open(page)
  const html = '<p>One <b>bold</b></p><p style="color:red"><i>slanted</i></p>'
  await pasteText(page, { 'text/html': html, 'text/plain': 'One bold\nslanted' })
  expect(await written(page)).toEqual(['One bold', 'slanted'])
  const { paragraphs } = await story(page)
  expect(paragraphs[0]!.runs[1]!.look).toEqual({ weight: 700 })
  expect(paragraphs[1]!.runs[0]!.look).toEqual({ italic: true })
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+Shift+V')
  await pasteText(page, { 'text/plain': 'Plain\nwords' })
  expect((await story(page)).paragraphs.map(({ runs }) => runs)).toEqual([
    [{ text: 'Plain' }],
    [{ text: 'words' }],
  ])
})

test('TXT-6: text copied from a box comes back with its look', async ({ desk }) => {
  const { page } = await desk.open(({ book }) =>
    textBox(book, [[{ text: 'Sea ' }, { text: 'side', look: { weight: 700 } }]]),
  )
  await open(page)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Control+v')
  await expect.poll(() => written(page)).toEqual(['Sea side', 'Sea side'])
  const { paragraphs } = await story(page)
  expect(paragraphs[1]!.runs).toEqual(paragraphs[0]!.runs)
})

test('TXT-6: cut text comes back with its blank lines and spaces', async ({ desk }) => {
  const lines = ['The big house', '', 'Third']
  const { page } = await desk.open(withText(...lines))
  await open(page)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+x')
  await expect.poll(() => written(page)).toEqual([''])
  await page.keyboard.press('Control+v')
  await expect.poll(() => written(page)).toEqual(lines)
  await page.keyboard.press('Control+Home')
  for (let count = 0; count < 4; count += 1) await page.keyboard.press('ArrowRight')
  for (let count = 0; count < 4; count += 1) await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Control+x')
  await expect.poll(() => written(page)).toEqual(['The house', '', 'Third'])
  await page.keyboard.press('Control+v')
  await expect.poll(() => written(page)).toEqual(lines)
})

test('a contents page keeps the words already on the page', async ({ desk }) => {
  const words = 'For Grandma'
  const { page } = await desk.open(({ book }) => [
    {
      type: 'changeBook',
      values: { chapters: [{ id: newId(), name: 'The lake', startPageId: book.pages[4]!.id }] },
    },
    ...textBox(book, plain(words), {}, 'heading'),
  ])
  await click(page, 300, 600)
  await page.getByRole('button', { name: 'Make page 3 the contents page' }).click()
  const stories = async () => JSON.stringify((await bookOf(page)).stories)
  await expect.poll(stories).toContain('"contents"')
  expect(await stories()).toContain(words)
})

test('TXT-7: quotes, dashes and dots are tidied in a step of their own', async ({ desk }) => {
  const { page } = await desk.open(withText(''))
  await open(page)
  await page.keyboard.type('"Hi"')
  expect(await written(page)).toEqual(['“Hi”'])
  await page.keyboard.press('Control+z')
  expect(await written(page)).toEqual(['“Hi"'])
})

test('TXT-5: text that is too long says so, and can shrink or grow its box', async ({ desk }) => {
  const long = 'We walked along the shore until the light was gone. '.repeat(12)
  const { page } = await desk.open(withText(long))
  await open(page)
  await expect(page.getByText('This text is longer than its box.')).toBeVisible()
  await page.screenshot({ path: 'dist/screens/text-overflow.png' })
  await page.getByRole('button', { name: 'Shrink text' }).click()
  await expect(page.getByText('This text is longer than its box.')).toHaveCount(0)
  expect((await boxOn(page)).height).toBe(120)
  await page.keyboard.press('Control+z')
  await page.getByRole('button', { name: 'Grow box' }).click()
  await expect(page.getByText('This text is longer than its box.')).toHaveCount(0)
  expect((await boxOn(page)).height).toBeGreaterThan(120)
  await expect(page.getByLabel('Text on the page')).toBeFocused()
})

test('TXT-11 and TXT-12: a clear notice for other scripts, and emoji as pictures', async ({
  desk,
}) => {
  const { page } = await desk.open(withText('Beach 🏖️🌊 day'))
  await open(page)
  await expect(page.getByText('Emoji print as pictures')).toBeVisible()
  await page.keyboard.press('Control+End')
  await page.getByLabel('Text on the page').evaluate((area: HTMLTextAreaElement) => {
    area.value = ' مرحبا'
    area.dispatchEvent(new InputEvent('input', { bubbles: true }))
  })
  await expect(page.locator('.text-bar')).toContainText('can’t be set yet')
  await page.screenshot({ path: 'dist/screens/text-scripts.png' })
})

test('styles, changes made by hand, and a new style', async ({ desk }) => {
  const { page } = await desk.open(withText('First words', 'Second'))
  await open(page)
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Control+Shift+ArrowRight')
  await page.keyboard.press('Control+b')
  expect((await story(page)).paragraphs[0]!.runs[0]).toEqual({
    text: 'First ',
    look: { weight: 700 },
  })
  await expect(page.getByText('Changed by hand')).toBeVisible()
  await page.getByRole('button', { name: 'Clear changes' }).click()
  expect((await story(page)).paragraphs[0]!.runs).toEqual([{ text: 'First words' }])
  await page.getByLabel('Style', { exact: true }).selectOption({ label: 'Heading' })
  expect((await story(page)).paragraphs.map(({ styleId }) => styleId)).toEqual(['heading', 'body'])
  await page.getByRole('button', { name: 'Align right' }).first().click()
  await page.getByRole('button', { name: 'Update style' }).click()
  expect((await bookOf(page)).styles.heading!.paragraph.align).toBe('right')
  await expect(page.getByText('Changed by hand')).toHaveCount(0)
  await page.getByRole('switch', { name: 'Precise' }).check()
  await page.getByRole('button', { name: 'New style' }).click()
  await page.getByLabel('Style name').fill('Quiet')
  await page.getByRole('button', { name: 'Add style' }).click()
  await page.getByRole('tab', { name: 'Text styles' }).click()
  await page.getByRole('button', { name: /^Quiet/ }).click()
  await page.getByRole('tabpanel').getByLabel('Size').fill('20')
  await page.keyboard.press('Enter')
  const added = Object.values((await bookOf(page)).styles).find(({ name }) => name === 'Quiet')!
  expect(added.text.size).toBe(20)
  expect((await story(page)).paragraphs[0]!.styleId).toBe(added.id)
  await page.getByRole('button', { name: 'Delete style' }).click()
  expect((await story(page)).paragraphs[0]!.styleId).toBe('body')
})

test('automatic text follows the book', async ({ desk }) => {
  const { page } = await desk.open(withText('Page '))
  await open(page)
  await page.keyboard.press('Control+End')
  await page.getByRole('button', { name: 'Add automatic text' }).click()
  await page.getByRole('menuitem', { name: /^Page number: 3/ }).click()
  expect(await written(page)).toEqual(['Page {pageNumber}'])
  await page.keyboard.press('Backspace')
  expect(await written(page)).toEqual(['Page '])
})

test('TXT-9: find and replace reaches every page as one step', async ({ desk }) => {
  const { page } = await desk.open(({ book }) => [
    ...textBox(book, plain('The lake house, the Lake')),
    ...textBox(book, plain('A lake'), { y: 300 }).map((command) =>
      command.type === 'addObjects' ? { ...command, pageId: book.pages[4]!.id } : command,
    ),
    ...textBox(book, plain('Locked lake'), { y: 300, locked: true }),
  ])
  await page.keyboard.press('Control+f')
  await page.getByLabel('Find', { exact: true }).fill('lake')
  await expect(page.getByRole('status').getByText('4 matches')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByText('1 of 4 matches')).toBeVisible()
  await expect(page.locator('.typing-selection')).toHaveCount(1)
  await expect(page.getByLabel('Find', { exact: true })).toBeFocused()
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: `dist/screens/text-find-${colorScheme}.png` })
  }
  await page.getByLabel('Replace with').fill('river')
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  expect(await written(page)).toEqual(['The river house, the Lake'])
  await expect(page.getByText('1 of 3 matches')).toBeVisible()
  await page.getByRole('button', { name: 'Replace all' }).click()
  expect(await written(page)).toEqual(['The river house, the river'])
  expect((await steps(page)).names.slice(-2)).toEqual(['Replace text', 'Replace all'])
  await expect(page.getByText('1 match', { exact: true })).toBeVisible()
  await expect(page.getByText('Matches in locked boxes stay as they are.')).toBeVisible()
  await page.getByLabel('Find', { exact: true }).press('Escape')
  await expect(page.getByLabel('Find', { exact: true })).toHaveCount(0)
})

test('TXT-2 to TXT-4: the side panel sets text, shapes, lines and the book', async ({ desk }) => {
  const { page } = await desk.open(withText('Words to look at', 'and more'))
  const panel = page.getByRole('complementary', { name: 'Settings for the selection' })
  await panel.getByLabel('Title', { exact: true }).fill('Lakes')
  expect((await bookOf(page)).title).toBe('Lakes')
  await click(page, 340, 90)
  await panel.getByRole('textbox', { name: 'Size' }).fill('400')
  await page.keyboard.press('Enter')
  expect((await story(page)).paragraphs[1]!.runs[0]!.look).toEqual({ size: 300 })
  await page.keyboard.press('Control+z')
  await panel.getByRole('textbox', { name: 'Size' }).click()
  await click(page, 500, 600)
  await click(page, 340, 90)
  const before = await bookOf(page)
  await page.getByRole('switch', { name: 'Precise' }).check()
  await panel.getByLabel('Columns').fill('2')
  expect((await boxOn(page)).columns).toBe(2)
  await page.keyboard.press('Control+z')
  await page.getByRole('switch', { name: 'Precise' }).uncheck()
  await panel.getByRole('switch', { name: 'Background' }).check()
  expect((await boxOn(page)).background).not.toBeNull()
  expect((await bookOf(page)).styles).toEqual(before.styles)
  await click(page, 500, 600)
  await page.getByRole('button', { name: 'Add to page' }).click()
  await page.getByRole('menuitem', { name: 'Oval' }).click()
  await panel.getByRole('combobox', { name: 'Shape' }).selectOption('rectangle')
  await page.getByRole('button', { name: 'Add to page' }).click()
  await page.getByRole('menuitem', { name: 'Line' }).click()
  await panel.getByLabel('Thickness').fill('4')
  await page.keyboard.press('Enter')
  const all = await objects(page)
  expect(all.find(({ kind }) => kind === 'shape')).toMatchObject({ shape: 'rectangle' })
  expect(all.find(({ kind }) => kind === 'line')).toMatchObject({ thickness: 4 })
})

test('Simple and Precise show the same book', async ({ desk }) => {
  const { page } = await desk.open(withText('Same'))
  await click(page, 340, 90)
  const [book, { names }] = [await bookOf(page), await steps(page)]
  await page.getByRole('switch', { name: 'Precise' }).check()
  await page.getByRole('switch', { name: 'Precise' }).uncheck()
  expect(await bookOf(page)).toEqual(book)
  expect((await steps(page)).names).toEqual(names)
})

const story1 = (field: FieldName): Run[][] => [
  [{ text: 'A week at ' }, { field, look: { italic: true } }],
  [
    { text: 'We rented the small house by the water and stayed out ' },
    { text: 'until dark', look: { weight: 700 } },
    { text: ' every single day.' },
  ],
]

test('pictures of typing, selection and styles', async ({ desk }) => {
  const { page } = await desk.open(({ book }) => textBox(book, story1('bookTitle')))
  await open(page)
  await page.keyboard.press('Control+End')
  for (let press = 0; press < 5; press += 1) {
    const { x, y } = await at(page, 60, 80)
    await page.mouse.move(x, y)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -100)
    await page.keyboard.up('Control')
  }
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: `dist/screens/text-typing-${colorScheme}.png` })
    await page.keyboard.press('Shift+Control+ArrowLeft')
    await page.keyboard.press('Shift+ArrowUp')
    await page.getByRole('switch', { name: 'Precise' }).check()
    await page.screenshot({ path: `dist/screens/text-selection-${colorScheme}.png` })
    await page.getByRole('switch', { name: 'Precise' }).uncheck()
    await page.keyboard.press('Control+End')
    await page.getByRole('tab', { name: 'Text styles' }).click()
    await page.screenshot({ path: `dist/screens/text-styles-${colorScheme}.png` })
    await page.getByRole('button', { name: /^Heading/ }).click()
    await page.screenshot({ path: `dist/screens/text-style-${colorScheme}.png` })
    await page.getByRole('button', { name: 'All styles' }).click()
  }
})

test.describe('fonts of this PC', () => {
  const { LOCALAPPDATA } = process.env
  test.beforeAll(() => {
    const folder = resolve('test-results/windows')
    const fontsIn = join(folder, 'Microsoft/Windows/Fonts')
    const alice = 'packages/text/fonts/alice/Alice-Regular.ttf'
    renameFont(alice, fontsIn, 'Beach')
    renameFont(alice, fontsIn, 'Atlas', (bytes, os2) => bytes.writeUInt16BE(2, os2 + 8))
    process.env.LOCALAPPDATA = folder
  })
  test.afterAll(() => {
    if (LOCALAPPDATA === undefined) delete process.env.LOCALAPPDATA
    else process.env.LOCALAPPDATA = LOCALAPPDATA
  })

  test('come after the bundled ones and say which won’t export', async ({ desk }) => {
    const { page } = await desk.open(withText('Words'))
    await click(page, 340, 90)
    const list = page.getByLabel('Font', { exact: true })
    const names = await list.locator('option').allTextContents()
    const places = ['PT Serif', 'Atlas (won’t export)', 'Beach'].map((name) => names.indexOf(name))
    expect(places[0]).toBeGreaterThanOrEqual(0)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
    await list.selectOption('Atlas')
    await expect(page.getByText('doesn’t allow it in print files')).toBeVisible()
    expect((await story(page)).paragraphs[0]!.runs[0]!.look).toEqual({ family: 'Atlas' })
    await page.screenshot({ path: 'dist/screens/text-fonts.png' })
  })
})
