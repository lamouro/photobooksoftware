import { applyCommands, type Book, type Box, type PageObject } from '@photobook/core'
import { bleedBox, pageSheet } from '@photobook/render'
import { expect, test } from 'vitest'
import {
  applyLayout,
  arrange,
  coverGeometry,
  defaultSpacing,
  findLayout,
  type Layout,
  layoutFromPage,
  layouts,
  layoutsFor,
  mirrorLayout,
  mirrorPage,
  photoSlots,
  readLayoutFile,
  respace,
  shufflePhotos,
  writeLayoutFile,
} from '../src/index.ts'
import { pageId, sampleBook, shapes } from './samples.ts'

const byId = (id: string): Layout => {
  const layout = findLayout(layouts, id)
  if (!layout) throw new Error(`There is no ${id}`)
  return layout
}
const isInside = (box: Box, room: Box) =>
  box.x >= room.x - 0.01 &&
  box.y >= room.y - 0.01 &&
  box.x + box.width <= room.x + room.width + 0.01 &&
  box.y + box.height <= room.y + room.height + 0.01
const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.01 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.01
const run = (book: Book, commands: Parameters<typeof applyCommands>[1]) =>
  applyCommands(book, commands)
const objects = (book: Book, index: number): PageObject[] => book.pages[index]?.objects ?? []
const photosOn = (book: Book, index: number) =>
  objects(book, index).flatMap((object) => (object.kind === 'photo' ? [object.photoId] : []))
const boxes = (book: Book, index: number) =>
  objects(book, index).map(({ x, y, width, height }) =>
    [x, y, width, height].map((value) => Number(value.toFixed(4))),
  )

test('there are 80 page and spread layouts in the planned groups, and 12 cover layouts', () => {
  const pages = layouts.filter(({ kind }) => kind === 'page').map((item) => photoSlots(item).length)
  const count = (from: number, to = from) =>
    pages.filter((photos) => photos >= from && photos <= to).length
  expect([0, 1, 2, 3, 4, 5, 6].map((photos) => count(photos))).toEqual([6, 10, 10, 10, 10, 6, 6])
  expect([count(7, 9), count(10, 16)]).toEqual([6, 4])
  expect(layouts.filter(({ kind }) => kind === 'spread')).toHaveLength(12)
  expect(layouts.filter(({ kind }) => kind === 'cover')).toHaveLength(12)
  expect(new Set(layouts.map(({ id }) => id)).size).toBe(92)
  expect(new Set(layouts.map(({ name }) => name)).size).toBe(92)
})

for (const [shape, spec] of Object.entries(shapes)) {
  for (const mirrored of [false, true]) {
    test(`every layout stays in its area without overlaps: ${shape}, mirrored ${mirrored}`, () => {
      const book = sampleBook(spec)
      for (const plain of layouts.filter(({ kind }) => kind !== 'cover')) {
        const layout = mirrored ? mirrorLayout(plain) : plain
        const placements = arrange(book, pageId(book, 1), layout)
        const parts = placements.flatMap(({ slot, parts: all }) =>
          all.map((part) => ({ ...part, slot })),
        )
        for (const { slot, box, pageId: id } of parts) {
          const page = book.pages.find((item) => item.id === id)
          if (!page) throw new Error('No page')
          const sheet = pageSheet(book, page)
          const margin = spec.profile.safeMargin
          const crosses = slot.on === 'both'
          const safe = {
            x: crosses ? 0 : margin,
            y: margin,
            width: sheet.trim.width - (crosses ? 0 : 2 * margin),
            height: sheet.trim.height - 2 * margin,
          }
          expect(isInside(box, slot.bleed ? bleedBox(sheet) : safe), layout.id).toBe(true)
          expect(Math.min(box.width, box.height), layout.id).toBeGreaterThan(12)
          if (slot.kind === 'text') expect(slot.bleed, layout.id).toBe(false)
        }
        for (const [index, a] of parts.entries()) {
          for (const b of parts.slice(index + 1)) {
            if (a.pageId !== b.pageId || a.slot.overlaps || b.slot.overlaps) continue
            expect(overlap(a.box, b.box), layout.id).toBe(false)
          }
        }
      }
    })
  }

  for (const cover of ['softcover', 'hardcover', 'dustjacket', 'layflat'] as const) {
    test(`every cover layout stays in its area: ${shape}, ${cover}`, () => {
      const book = sampleBook({ ...spec, cover })
      const { safe, sheet } = coverGeometry(book)
      for (const layout of layouts.filter(({ kind }) => kind === 'cover')) {
        const placements = arrange(book, book.cover.id, layout)
        for (const { slot, whole } of placements) {
          const area = slot.bleed ? bleedBox(sheet) : slot.on === 'back' ? safe.back : safe.front
          expect(isInside(whole, area), layout.id).toBe(true)
        }
        for (const [index, a] of placements.entries()) {
          for (const b of placements.slice(index + 1)) {
            if (a.slot.overlaps || b.slot.overlaps) continue
            expect(overlap(a.whole, b.whole), layout.id).toBe(false)
          }
        }
      }
    })
  }
}

const four = ['photo-1', 'photo-2', 'photo-3', 'photo-4']
const withFour = () => {
  const book = sampleBook()
  const { commands } = applyLayout(book, pageId(book, 1), byId('four-grid'), { photoIds: four })
  return run(book, commands)
}

test('changing layout keeps reading order, and extra photos are reported, not lost', () => {
  let book = withFour()
  for (const id of ['four-large-left', 'four-uneven', 'nine-grid', 'four-bleed-top', 'four-grid']) {
    const { commands, extra } = applyLayout(book, pageId(book, 1), byId(id))
    expect(extra).toEqual([])
    book = run(book, commands)
    expect(new Set(photosOn(book, 1).filter(Boolean))).toEqual(new Set(four))
  }
  expect(photosOn(book, 1)).toEqual(four)
  const fewer = applyLayout(book, pageId(book, 1), byId('two-columns'))
  expect(fewer.extra).toEqual(['photo-3', 'photo-4'])
  book = run(book, fewer.commands)
  expect(photosOn(book, 1)).toEqual(['photo-1', 'photo-2'])
})

test('more frames than photos leaves empty frames', () => {
  const book = withFour()
  const next = run(book, applyLayout(book, pageId(book, 1), byId('six-tall-grid')).commands)
  expect(photosOn(next, 1)).toEqual([...four, null, null])
})

test('typed words and captions stay with their page and photo', () => {
  let book = sampleBook()
  const id = pageId(book, 1)
  book = run(book, applyLayout(book, id, byId('one-offset'), { photoIds: ['photo-1'] }).commands)
  const caption = objects(book, 1).find((object) => object.kind === 'text')
  if (caption?.kind !== 'text') throw new Error('No caption')
  const typed = {
    id: caption.storyId,
    paragraphs: [{ styleId: 'caption', runs: [{ text: 'Kept' }] }],
  }
  book = run(book, [{ type: 'putStories', stories: [typed] }])
  book = run(book, applyLayout(book, id, byId('one-oval')).commands)
  const frame = objects(book, 1).find((object) => object.kind === 'photo')
  expect(frame?.kind === 'photo' && frame.captionId).toBe(caption.id)
  book = run(book, applyLayout(book, id, byId('one-full')).commands)
  expect(Object.values(book.stories)).toContainEqual(typed)
})

test('a photo across the fold is two matching halves and becomes one again', () => {
  let book = sampleBook()
  const id = pageId(book, 1)
  book = run(book, applyLayout(book, id, byId('spread-full'), { photoIds: ['photo-0'] }).commands)
  const [left, right] = [objects(book, 1)[0], objects(book, 2)[0]]
  if (left?.kind !== 'photo' || right?.kind !== 'photo') throw new Error('No halves')
  expect(left.groupId).toBe(right.groupId)
  const photo = book.photos['photo-0']
  if (!photo) throw new Error('No photo')
  const scaleOf = ({ crop, width, height }: typeof left) =>
    crop.zoom * Math.max(width / photo.width, height / photo.height)
  expect(scaleOf(left)).toBeCloseTo(scaleOf(right), 6)
  const edge = (frame: typeof left, side: number) =>
    frame.crop.x * photo.width + (side * frame.width) / 2 / scaleOf(frame)
  expect(edge(left, 1)).toBeCloseTo(edge(right, -1), 3)
  const next = applyLayout(book, id, byId('spread-facing'))
  expect(photosOn(run(book, next.commands), 1)).toEqual(['photo-0'])
  const single = run(book, applyLayout(book, pageId(book, 2), byId('one-page')).commands)
  expect([photosOn(single, 1), photosOn(single, 2)]).toEqual([[], ['photo-0']])
})

test('gap and margin move the whole layout and keep every object', () => {
  const book = withFour()
  const id = pageId(book, 1)
  const ids = objects(book, 1).map((object) => object.id)
  const wide = run(book, respace(book, id, { gap: 40, margin: 60 }, layouts).commands)
  expect(objects(wide, 1).map((object) => object.id)).toEqual(ids)
  const [first, second] = objects(wide, 1)
  if (!first || !second) throw new Error('No frames')
  expect(first.x).toBeCloseTo(60)
  expect(second.x - first.x - first.width).toBeCloseTo(40)
  const back = run(wide, respace(wide, id, defaultSpacing(book), layouts).commands)
  expect(boxes(back, 1)).toEqual(boxes(book, 1))
})

const largest = (from: Book) =>
  objects(from, 1).toSorted((a, b) => b.width * b.height - a.width * a.height)[0]

test('mirroring keeps the large photo large, and twice is no change', () => {
  let book = sampleBook()
  const id = pageId(book, 1)
  const start = applyLayout(book, id, byId('four-large-left'), { photoIds: four, bySlot: true })
  book = run(book, start.commands)
  const once = run(book, mirrorPage(book, id, layouts).commands)
  expect(largest(once)).toMatchObject({ photoId: 'photo-1' })
  expect(largest(once)?.x).toBeGreaterThan(largest(book)?.x ?? 0)
  expect(once.pages[1]?.layoutId).toBe('four-large-left.mirrored')
  const twice = run(once, mirrorPage(once, id, layouts).commands)
  expect(boxes(twice, 1)).toEqual(boxes(book, 1))
  expect(photosOn(twice, 1)).toEqual(photosOn(book, 1))
})

test('shuffling moves every photo and loses none', () => {
  const book = withFour()
  const next = run(book, shufflePhotos(book, pageId(book, 1)))
  const now = photosOn(next, 1)
  expect(new Set(now)).toEqual(new Set(four))
  expect(now).toHaveLength(4)
  expect(now.every((id, index) => id !== four[index])).toBe(true)
})

test('layouts for the photos on the page come first', () => {
  const book = withFour()
  const list = layoutsFor(book, pageId(book, 1), 'page', layouts)
  expect(list).toHaveLength(68)
  expect(list.slice(0, 10).every((layout) => photoSlots(layout).length === 4)).toBe(true)
  expect(layoutsFor(book, pageId(book, 0), 'spread', layouts)).toEqual([])
})

test('a page saved as a layout gives the same page back, without its photos or words', () => {
  let book = sampleBook()
  const id = pageId(book, 1)
  const photoIds = ['photo-1', 'photo-2', 'photo-3']
  for (const name of ['three-stair', 'three-bleed-side', 'two-tall-small', 'letter', 'three-row']) {
    book = run(book, applyLayout(book, id, byId(name), { photoIds }).commands)
    const page = book.pages[1]
    if (!page) throw new Error('No page')
    const saved = layoutFromPage(book, page, 'Mine')
    expect(JSON.stringify(saved)).not.toMatch(/photo-\d/)
    const read = readLayoutFile(writeLayoutFile(saved))
    if (!read) throw new Error('Not read back')
    expect({ ...read, id: saved.id }).toEqual(saved)
    const again = run(book, applyLayout(book, id, read).commands)
    const [a, b] = [boxes(again, 1), boxes(book, 1)].map((list) => list.flat())
    a?.forEach((value, index) => expect(Math.abs(value - (b?.[index] ?? 0))).toBeLessThan(0.02))
  }
})

test('damaged or foreign layout files are refused', () => {
  const book = withFour()
  const page = book.pages[1]
  if (!page) throw new Error('No page')
  const saved = layoutFromPage(book, page, 'Mine')
  const change = (values: object) => writeLayoutFile({ ...saved, ...values })
  const [slot] = saved.slots
  for (const text of [
    '',
    '{',
    'null',
    JSON.stringify(saved),
    change({ extra: 1 }),
    change({ kind: 'cover' }),
    change({ slots: [{ ...slot, box: [0, 0, 1] }] }),
    change({ slots: [{ ...slot, box: [0, 0, 1, 99] }] }),
    change({ slots: Array.from({ length: 101 }, () => slot) }),
    change({ name: 'x'.repeat(3_000_000) }),
  ]) {
    expect(readLayoutFile(text)).toBeNull()
  }
})
