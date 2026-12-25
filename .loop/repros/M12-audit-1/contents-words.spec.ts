import { expect } from '@playwright/test'
import { addObject, type Command, newId, spreadsOf, type TextBox } from '@photobook/core'
import { bookOf, click, test } from './editor/desk.ts'

test('making a contents page keeps the words already typed on that page', async ({ desk }) => {
  const words = 'For Grandma, who taught us to swim'
  const { page } = await desk.open(({ book }) => [
    { type: 'changeBook', values: { chapters: [{ id: newId(), name: 'The lake', startPageId: book.pages[4]!.id }] } },
    ...addObject(book, spreadsOf(book)[1]!, 'text').commands.map((command): Command => {
      if (command.type === 'putStories')
        return { ...command, stories: command.stories.map((story) => ({ ...story, paragraphs: [{ styleId: 'heading', runs: [{ text: words }] }] })) }
      if (command.type !== 'addObjects') return command
      return { ...command, pageId: book.pages[2]!.id, objects: command.objects.map((object) => ({ ...object, x: 60, y: 300, width: 300, height: 60 }) as TextBox) }
    }),
  ])
  const written = async () => JSON.stringify((await bookOf(page)).stories)
  expect(await written()).toContain(words)
  await click(page, 300, 600)
  await page.getByRole('button', { name: 'Make page 3 the contents page' }).click()
  await expect.poll(written).toContain('Contents')
  expect(await written()).toContain(words)
})
