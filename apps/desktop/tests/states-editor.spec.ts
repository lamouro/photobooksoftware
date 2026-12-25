import { expect } from '@playwright/test'
import { addObject, spreadsOf } from '@photobook/core'
import { capture } from './app.ts'
import { at, click, frameOn, test } from './editor/desk.ts'
import { togglePrecise } from './reach.ts'

test('the editor empty, filled, precise and cropping', async ({ desk }) => {
  const { page } = await desk.open(() => [])
  await capture(page, 'editor-empty')
  await desk.open(({ book, photoIds }) => [
    ...frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 220, height: 160 }),
    ...frameOn(book, photoIds[2]!, { x: 300, y: 60, width: 200, height: 300 }),
    ...frameOn(book, null, { x: 60, y: 260, width: 220, height: 100 }),
  ])
  await capture(page, 'editor-filled')
  await click(page, -440, 140)
  await expect(page.getByRole('slider', { name: 'Brightness' })).toBeVisible()
  await capture(page, 'editor-photo-selected')
  await togglePrecise(page)
  await capture(page, 'editor-photo-precise')
  const { x, y } = await at(page, -440, 140)
  await page.mouse.dblclick(x, y)
  await expect(page.getByRole('button', { name: 'Accept crop' })).toBeVisible()
  await capture(page, 'editor-cropping')
})

test('text that is too long, find and replace, and text styles', async ({ desk }) => {
  const { page } = await desk.open(({ book }) =>
    addObject(book, spreadsOf(book)[1]!, 'text').commands.map((command) => {
      if (command.type === 'addObjects') {
        const place = { x: 60, y: 80, width: 300, height: 120 }
        const objects = command.objects.map((object) => ({ ...object, ...place }))
        return { ...command, pageId: book.pages[2]!.id, objects }
      }
      if (command.type !== 'putStories') return command
      const text = 'We walked along the shore until the light was gone. '.repeat(12)
      const paragraphs = [{ styleId: 'body', runs: [{ text }] }]
      return { type: 'putStories', stories: [{ ...command.stories[0]!, paragraphs }] }
    }),
  )
  await click(page, 340, 90)
  await expect(page.getByText('This text is longer than its box.')).toBeVisible()
  await capture(page, 'text-too-long')
  await page.getByRole('tab', { name: 'Text styles' }).click()
  await capture(page, 'text-styles-list')
  await page.keyboard.press('Control+f')
  await page.getByLabel('Find', { exact: true }).fill('shore')
  await expect(page.getByRole('status').getByText('12 matches')).toBeVisible()
  await capture(page, 'text-found')
  await page.getByLabel('Find', { exact: true }).fill('mountain')
  await capture(page, 'text-not-found')
})

test('a new book and its printer measurements', async ({ desk }) => {
  const { page } = desk
  await page.evaluate(() => harness.newBook())
  await capture(page, 'new-book-choices')
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await page.getByRole('button', { name: 'Printer measurements' }).click()
  const width = page.getByRole('dialog').getByLabel('Exported cover width')
  await width.fill('999in')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await capture(page, 'new-book-wrong-measurement')
})
