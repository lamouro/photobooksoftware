import { expect } from '@playwright/test'
import { addObject, type Command, spreadsOf, type TextBox } from '@photobook/core'
import { bookOf, click, test } from './editor/desk.ts'

test('cutting text and pasting it back keeps the empty line between paragraphs', async ({ desk }) => {
  const { page } = await desk.open(({ book }) =>
    addObject(book, spreadsOf(book)[1]!, 'text').commands.map((command): Command => {
      if (command.type === 'putStories')
        return { ...command, stories: command.stories.map((story) => ({ ...story, paragraphs: ['First', '', 'Third'].map((text) => ({ styleId: 'body', runs: text ? [{ text }] : [] })) })) }
      if (command.type !== 'addObjects') return command
      return { ...command, pageId: book.pages[2]!.id, objects: command.objects.map((object) => ({ ...object, x: 60, y: 80, width: 300, height: 200 }) as TextBox) }
    }),
  )
  const written = async () =>
    Object.values((await bookOf(page)).stories)[0]!.paragraphs.map(({ runs }) => runs.map((run) => ('text' in run ? run.text : '')).join(''))
  await click(page, 100, 90)
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  const before = await written()
  expect(before).toEqual(['First', '', 'Third'])
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+x')
  await expect.poll(written).toEqual([''])
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await written()).join('')).toBe('FirstThird')
  expect(await written()).toEqual(before)
})
