import { readFile } from 'node:fs/promises'
import { applyCommands, type Box, type PhotoFrame, spreadsOf } from '@photobook/core'
import { describePage } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import { photoFrame } from '../../core/tests/sample-book.ts'
import { applyLayout, findLayout, layouts, photoSlots } from '../src/index.ts'
import { pageId, profile, sampleBook, shapes } from './samples.ts'

const fonts = new Fonts()
await fonts.load(sampleBook().styles, [], (file) => readFile(`packages/text/fonts/${file}`))

const bookWithInside = (inside: number) =>
  sampleBook({ ...shapes.portrait, profile: { ...profile, bleed: { ...profile.bleed, inside } } })

const drawn = (book: ReturnType<typeof sampleBook>) =>
  [1, 2].map((index) => {
    const page = book.pages[index]
    if (!page) throw new Error('No page')
    return describePage(book, page, fonts).items.flatMap((item) =>
      item.kind === 'photo' && item.objectId ? [item.photoId] : [],
    )
  })

for (const inside of [0, 9]) {
  test(`a layout’s spread photos are drawn once on each page, inside bleed ${inside}`, () => {
    const book = bookWithInside(inside)
    expect(spreadsOf(book)[1]?.left?.id).toBe(pageId(book, 1))
    for (const layout of layouts.filter(({ kind }) => kind === 'spread')) {
      const photoIds = photoSlots(layout).map((_, index) => `photo-${index}`)
      const { commands } = applyLayout(book, pageId(book, 1), layout, { photoIds })
      const pages = drawn(applyCommands(book, commands))
      for (const page of pages) expect(new Set(page).size, layout.id).toBe(page.length)
      expect(new Set(pages.flat()), layout.id).toEqual(new Set(photoIds))
    }
  })

  test(`only a photo that reaches the other page is shared, inside bleed ${inside}`, () => {
    const book = bookWithInside(inside)
    const { width, height } = book.spec.trim
    const with1 = (box: Partial<PhotoFrame> & Box) =>
      drawn(
        applyCommands(book, [
          { type: 'addObjects', pageId: pageId(book, 1), objects: [photoFrame('photo-0', box)] },
        ]),
      )
    const full = { x: -9, y: -9, width: width + 9 + inside, height: height + 18 }
    expect(with1(full)).toEqual([['photo-0'], []])
    expect(with1({ ...full, width: width + 100 })).toEqual([['photo-0'], ['photo-0']])
  })
}

test('a full spread has the same photo on both pages', () => {
  const book = bookWithInside(9)
  const layout = findLayout(layouts, 'spread-full')
  if (!layout) throw new Error('No layout')
  const { commands } = applyLayout(book, pageId(book, 1), layout, { photoIds: ['photo-0'] })
  expect(drawn(applyCommands(book, commands))).toEqual([['photo-0'], ['photo-0']])
})
