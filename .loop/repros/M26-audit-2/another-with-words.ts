import assert from 'node:assert/strict'
import { addObject, applyCommands, spreadAt, spreadIndexOf } from '@photobook/core'
import { layouts, tryAnother } from '@photobook/layouts'
import { heldOn, sorted } from './sorted.ts'

const stuck: string[] = []
for (const count of [1, 2, 3, 4, 5, 6]) {
  const book = sorted(80, [count], 80)
  const pageId = book.pages[3]!.id
  const { commands } = addObject(book, spreadAt(book, spreadIndexOf(book, pageId))!, 'text', {
    x: 100,
    y: 100,
  })
  let next = applyCommands(
    book,
    commands.map((command) =>
      command.type === 'putStories'
        ? {
            ...command,
            stories: command.stories.map((story) => ({
              ...story,
              paragraphs: [{ styleId: 'body', runs: [{ text: 'Our first day' }] }],
            })),
          }
        : command.type === 'addObjects'
          ? { ...command, pageId }
          : command,
    ),
  )
  for (let press = 1; press <= 3; press++) {
    const step = tryAnother(next, pageId, layouts)
    if (!step.length) {
      stuck.push(`${count} photos, press ${press}`)
      break
    }
    next = applyCommands(next, step)
    assert.equal(heldOn(next, 3).length, count)
  }
}
assert.deepEqual(stuck, [])
