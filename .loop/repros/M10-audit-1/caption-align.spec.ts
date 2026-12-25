import { expect } from '@playwright/test'
import type { Command } from '@photobook/core'
import { addObject, spreadsOf } from '@photobook/core'
import { click, frameOn, objects, test } from './editor/desk.ts'

test('aligning a photo takes its linked caption along', async ({ desk }) => {
  const { page } = await desk.open(({ book, photoIds }) => {
    const photo = frameOn(book, photoIds[0]!, { x: 60, y: 60, width: 220, height: 160 })
    const { commands, ids } = addObject(book, spreadsOf(book)[1]!, 'text', { x: -400, y: 300 })
    return [...commands, ...photo.map((command): Command =>
      command.type === 'addObjects'
        ? { ...command, objects: command.objects.map((item) => ({ ...item, captionId: ids[0]! }) as typeof item) }
        : command)]
  })
  const gap = async () => {
    const all = await objects(page)
    const [photo, words] = ['photo', 'text'].map((kind) => all.find((item) => item.kind === kind)!)
    return { x: words!.x - photo!.x, y: words!.y - photo!.y, at: photo!.x }
  }
  const before = await gap()
  await click(page, -450, 80)
  await page.getByRole('button', { name: 'Align right' }).click()
  const after = await gap()
  expect(after.at).not.toBeCloseTo(before.at)
  expect(after.x).toBeCloseTo(before.x)
})
