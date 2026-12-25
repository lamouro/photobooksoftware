import { applyCommands, coverGeometry, createBook, includedProfiles, makeSpec } from '@photobook/core'
import { checkBook, describeBook } from '@photobook/render/check'
import { Fonts } from '@photobook/text'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const fonts = new Fonts()
for (const face of fonts.faces) fonts.add(face, readFileSync(`packages/text/fonts/${face.file}`))

test('a title that sits in the safe middle of the spine is not said to run into the fold', () => {
  const profile = { ...includedProfiles[0]!, spineWidth: 36, exportedCover: { width: 1300, height: 846 }, hingeWidth: 27, coverWrap: 54, enteredFor: { pages: 20, paper: 'standard' as const } }
  const book = createBook(makeSpec({ size: '8x10', cover: 'hardcover', paper: 'standard', profile }))
  const { panels, safe } = coverGeometry(book)
  const { spine } = panels
  const [length, thick] = [300, 24]
  const box = {
    id: 'spine-title', kind: 'text' as const, storyId: 'spine-story',
    x: spine.x + spine.width / 2 - length / 2, y: spine.height / 2 - thick / 2, width: length, height: thick,
    angle: 90, groupId: null, locked: false, hidden: false, name: null,
    verticalAlign: 'middle' as const, inset: 0, background: null, columns: 1, columnGap: 0,
  }
  const titled = applyCommands(book, [
    { type: 'putStories', stories: [{ id: 'spine-story', paragraphs: [{ styleId: 'body', look: { align: 'center' }, runs: [{ text: 'By the sea', look: { size: 12 } }] }] }] },
    { type: 'addObjects', pageId: book.cover.id, objects: [box] },
  ])
  expect(safe.spine.width).toBeGreaterThan(24)
  const found = checkBook({ book: titled, drawings: describeBook(titled, fonts), fonts }).filter(({ objectId }) => objectId === 'spine-title')
  expect(found.map(({ message }) => message)).toEqual([])
})
