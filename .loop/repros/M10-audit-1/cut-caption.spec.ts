import { expect } from '@playwright/test'
import type { Command } from '@photobook/core'
import { addObject, spreadsOf } from '@photobook/core'
import { click, frameOn, objects, test } from './editor/desk.ts'

test('cut and paste of a photo with a caption gives back one photo and one caption', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) => {
    const photo = frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 220, height: 160 })
    const { commands, ids } = addObject(book, spreadsOf(book)[1]!, 'text', { x: -400, y: 300 })
    return [...commands, ...photo.map((command): Command =>
      command.type === 'addObjects'
        ? { ...command, objects: command.objects.map((item) => ({ ...item, captionId: ids[0]! }) as typeof item) }
        : command)]
  })
  expect(await objects(page)).toHaveLength(2)
  await click(page, -450, 80)
  await page.keyboard.press('Control+x')
  await page.waitForTimeout(300)
  await page.keyboard.press('Control+v')
  await expect.poll(async () => (await objects(page)).filter(({ kind }) => kind === 'photo').length).toBe(1)
  expect((await objects(page)).filter(({ kind }) => kind === 'text')).toHaveLength(1)
})
