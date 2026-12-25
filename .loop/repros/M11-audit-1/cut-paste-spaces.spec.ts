import { expect } from '@playwright/test'
import { addObject, type Command, spreadsOf, type TextBox } from '@photobook/core'
import { bookOf, click, test } from './editor/desk.ts'

test('a word cut with its space comes back with its space', async ({ desk }) => {
  const { page } = await desk.open(({ book }) =>
    addObject(book, spreadsOf(book)[1]!, 'text').commands.map((command): Command => {
      if (command.type === 'putStories')
        return { ...command, stories: command.stories.map((story) => ({ ...story, paragraphs: [{ styleId: 'body', runs: [{ text: 'The big house' }] }] })) }
      if (command.type !== 'addObjects') return command
      return { ...command, pageId: book.pages[2]!.id, objects: command.objects.map((object) => ({ ...object, x: 60, y: 80, width: 300, height: 200 }) as TextBox) }
    }),
  )
  const written = async () =>
    Object.values((await bookOf(page)).stories)[0]!.paragraphs[0]!.runs.map((run) => ('text' in run ? run.text : '')).join('')
  await click(page, 100, 90)
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  await page.keyboard.press('Home')
  for (let index = 0; index < 4; index += 1) await page.keyboard.press('ArrowRight')
  await page.keyboard.down('Shift')
  for (let index = 0; index < 4; index += 1) await page.keyboard.press('ArrowRight')
  await page.keyboard.up('Shift')
  await page.keyboard.press('Control+x')
  await expect.poll(written).toBe('The house')
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await written()).replaceAll(' ', '')).toBe('Thebighouse')
  expect(await written()).toBe('The big house')
})
