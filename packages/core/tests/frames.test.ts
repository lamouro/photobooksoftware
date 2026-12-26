import { expect, test } from 'vitest'
import {
  addGuide,
  addObject,
  applyCommands,
  type Book,
  clearGuides,
  copyObjects,
  copyStyle,
  dropPhotos,
  fillWith,
  foldBand,
  freePasteStep,
  guidesOn,
  hasFaceAtFold,
  isBook,
  isClip,
  isChange,
  linkCaption,
  pasteObjects,
  pasteStyle,
  type PhotoFrame,
  plainCrop,
  removeGuide,
  spreadObjects,
  spreadPages,
  spreadsOf,
  swapPhotos,
  wholeBook,
} from '../src/index.ts'
import { bookWith, middle, photos } from './book-with-frames.ts'
import { black, photoFrame, storyOf, textBox } from './sample-book.ts'

const [first, second] = photos as [(typeof photos)[0], (typeof photos)[0]]
const onLeft = (book: Book) => book.pages[1]!.objects
const onRight = (book: Book) => book.pages[2]!.objects

test('spreads start and end with a single page', () => {
  const spreads = spreadsOf(bookWith([])).map((spread) =>
    spreadPages(spread).map(({ order }) => order),
  )
  expect(spreads).toHaveLength(11)
  expect(spreads[0]).toEqual([0])
  expect(spreads[1]).toEqual([1, 2])
  expect(spreads.at(-1)).toEqual([19])
})

test('a dropped photo fills, replaces or makes a frame', () => {
  const empty = photoFrame(null, { x: 0, y: 0, width: 100, height: 100 })
  const full = photoFrame(first.id, {
    x: 0,
    y: 200,
    width: 100,
    height: 100,
    crop: { ...plainCrop, zoom: 3 },
  })
  const book = bookWith([empty, full])
  const spread = middle(book)
  const drop = (ids: string[], x: number, y: number) =>
    applyCommands(book, dropPhotos(book, spread, ids, { x: x - 576, y }).commands)
  expect(onLeft(drop([first.id], 50, 50))[0]).toMatchObject({ photoId: first.id })
  expect(onLeft(drop([second.id], 50, 250))[1]).toMatchObject({
    photoId: second.id,
    crop: plainCrop,
  })
  const made = onRight(drop([first.id], 576 + 300, 300))
  expect(made).toMatchObject([
    { kind: 'photo', photoId: first.id, x: 156, y: 192, width: 288, height: expect.closeTo(216) },
  ])
  expect(drop(['missing'], 50, 50)).toEqual(book)
  const several = onLeft(drop([first.id, second.id, first.id], 50, 250))
  expect(several.map((object) => (object as PhotoFrame).photoId)).toEqual([
    second.id,
    first.id,
    first.id,
  ])
})

test('two frames swap photos and keep their own shape', () => {
  const crop = { ...plainCrop, x: 0.2, zoom: 2 }
  const a = photoFrame(first.id, { crop })
  const b = photoFrame(second.id, { width: 40 })
  const book = bookWith([a], [b])
  const next = applyCommands(book, swapPhotos(book, middle(book), a.id, b.id))
  expect(onLeft(next)).toEqual([{ ...a, photoId: second.id, crop: plainCrop }])
  expect(onRight(next)).toEqual([{ ...b, photoId: first.id, crop }])
})

test('two frames on different spreads swap photos', () => {
  const [a, b] = [photoFrame(first.id), photoFrame(second.id)]
  const start = bookWith([a])
  const book = applyCommands(start, [
    { type: 'addObjects', pageId: start.pages[4]!.id, objects: [b] },
  ])
  const far = spreadsOf(book)[2]!
  const next = applyCommands(book, swapPhotos(book, far, b.id, a.id, middle(book)))
  expect(onLeft(next)).toMatchObject([{ id: a.id, photoId: second.id }])
  expect(next.pages[4]!.objects).toMatchObject([{ id: b.id, photoId: first.id }])
})

test('a photo fills its page or the spread to the bleed, behind the rest', () => {
  const other = photoFrame(null)
  const photo = photoFrame(first.id, { angle: 20 })
  const book = bookWith([], [other, photo])
  const spread = middle(book)
  const page = applyCommands(book, fillWith(book, spread, photo.id, 'page'))
  expect(onRight(page)[0]).toMatchObject({
    id: photo.id,
    x: -9,
    y: -9,
    width: 594,
    height: 738,
    angle: 0,
  })
  const both = applyCommands(book, fillWith(book, spread, photo.id, 'spread'))
  expect(onLeft(both)).toMatchObject([{ id: photo.id, x: -9, y: -9, width: 1170, height: 738 }])
  expect(onRight(both)).toEqual([other])
})

test('a photo across the fold has a lost band and warns about faces in it', () => {
  const face = (x: number) => ({
    ...first,
    analysis: {
      sharpness: 1,
      brightness: 1,
      lookalike: '',
      faces: [{ x, y: 0.4, width: 0.1, height: 0.1 }],
    },
  })
  const frame = photoFrame(first.id, { x: 376, y: 0, width: 400, height: 300 })
  const book = bookWith([frame])
  const spread = middle(book)
  const placed = spreadObjects(book, spread)[0]!.object as PhotoFrame
  expect(foldBand(book, spread, placed)).toEqual({ x: -18, y: 0, width: 36, height: 300 })
  const withFace = (x: number) => ({ ...book, photos: { ...book.photos, [first.id]: face(x) } })
  expect(hasFaceAtFold(withFace(0.45), spread, placed)).toBe(true)
  expect(hasFaceAtFold(withFace(0.1), spread, placed)).toBe(false)
  expect(foldBand(book, spread, { ...placed, x: 20 })).toBeNull()
  const layflat: Book = { ...book, spec: { ...book.spec, cover: 'layflat' } }
  expect(foldBand(layflat, spread, placed)).toBeNull()
})

test('new objects of every kind can be stored', () => {
  for (const kind of ['photo', 'text', 'rectangle', 'oval', 'line'] as const) {
    const book = bookWith([])
    const { commands, ids } = addObject(book, middle(book), kind)
    const next = applyCommands(book, commands)
    expect(onRight(next).map(({ id }) => id)).toEqual(ids)
    expect(isBook(next)).toBe(true)
  }
})

test('copies go to another book with their photos, text, groups and captions', () => {
  const story = storyOf('Low tide')
  const caption = { ...textBox(story.id), groupId: 'g' }
  const photo = photoFrame(first.id, { captionId: caption.id, groupId: 'g' })
  const start = bookWith([])
  const book = applyCommands(start, [
    { type: 'putStories', stories: [story] },
    { type: 'addObjects', pageId: start.pages[1]!.id, objects: [photo, caption] },
  ])
  const clip = JSON.parse(JSON.stringify(copyObjects(book, middle(book), [photo.id, caption.id])))
  expect(isClip(clip)).toBe(true)
  expect(isClip({ ...clip, objects: [{ side: 'left', object: {} }] })).toBe(false)
  const target = { ...bookWith([]), photos: {} }
  const { commands, ids } = pasteObjects(target, middle(target), clip, { x: 0, y: 0 })
  const next = applyCommands(target, commands)
  const [a, b] = onLeft(next) as [PhotoFrame, ReturnType<typeof textBox>]
  expect([a.id, b.id]).toEqual(ids)
  expect(ids).not.toContain(photo.id)
  expect(a).toMatchObject({ x: photo.x, y: photo.y, captionId: b.id, groupId: b.groupId })
  expect(a.groupId).not.toBe('g')
  expect(next.photos[a.photoId!]).toMatchObject({ fingerprint: first.fingerprint })
  expect(next.stories[b.storyId]?.paragraphs).toEqual(story.paragraphs)
  const again = applyCommands(book, pasteObjects(book, middle(book), clip, { x: 0, y: 0 }).commands)
  expect(Object.keys(again.photos)).toHaveLength(2)
  expect(freePasteStep(middle(book), clip)).toBe(12)
  expect(freePasteStep(middle(target), clip)).toBe(0)
})

test('a copy lives on the page it lands on, and a caption on the page of its photo', () => {
  const start = bookWith([])
  const photo = photoFrame(first.id, { x: 100, y: 100, width: 100, height: 100 })
  const caption = { ...textBox('words'), x: 50, y: 300, width: 100, height: 40 }
  const [left, right] = [start.pages[1]!.id, start.pages[2]!.id]
  const book = applyCommands(start, [
    { type: 'putStories', stories: [storyOf('Low tide', 'words')] },
    { type: 'addObjects', pageId: left, objects: [photo] },
    { type: 'addObjects', pageId: right, objects: [caption] },
  ])
  const clip = copyObjects(book, middle(book), [photo.id])
  const pasted = pasteObjects(book, middle(book), clip, { x: 500, y: 0 })
  const copied = applyCommands(book, pasted.commands)
  expect(onLeft(copied)).toEqual([photo])
  expect(onRight(copied)[1]).toMatchObject({ id: pasted.ids[0], x: 24, y: 100 })

  const linked = applyCommands(book, linkCaption(book, middle(book), photo.id, caption.id))
  expect(onRight(linked)).toEqual([])
  expect(onLeft(linked)).toEqual([
    { ...photo, captionId: caption.id },
    { ...caption, x: 626 },
  ])
})

test('a style is copied without moving the frame or changing its photo', () => {
  const border = { width: 3, color: black, position: 'inside' as const }
  const from = photoFrame(first.id, { border, shape: 'oval' })
  const to = photoFrame(second.id, { x: 99 })
  const book = bookWith([from, to])
  const clip = copyStyle(book, from)!
  const next = applyCommands(book, pasteStyle(book, middle(book), [to.id], clip))
  expect(onLeft(next)[1]).toEqual({ ...to, border, shape: 'oval' })
})

test('a text style is copied to every paragraph', () => {
  const start = bookWith([])
  const stories = [
    { id: 'one', paragraphs: [{ styleId: 'quote', runs: [{ text: 'A', look: { size: 30 } }] }] },
    storyOf('Other', 'two'),
  ]
  const boxes = [{ ...textBox('one'), inset: 7 }, textBox('two')]
  const book = applyCommands(start, [
    { type: 'putStories', stories },
    { type: 'addObjects', pageId: start.pages[1]!.id, objects: boxes },
  ])
  const clip = copyStyle(book, boxes[0]!)!
  const next = applyCommands(book, pasteStyle(book, middle(book), [boxes[1]!.id], clip))
  expect(onLeft(next)[1]).toMatchObject({ inset: 7, storyId: 'two' })
  expect(next.stories.two?.paragraphs).toEqual([
    {
      styleId: 'quote',
      runs: [
        { text: 'Other', look: { size: 30 } },
        { field: 'pageNumber', look: { size: 30 } },
      ],
    },
  ])
})

test('guides belong to a spread or to every page and can be cleared', () => {
  const book = bookWith([])
  const spread = middle(book)
  const one = applyCommands(book, addGuide(book, spread, 'x', 100, false))
  expect(guidesOn(one, middle(one))).toEqual([
    { pageId: book.pages[2]!.id, index: 0, axis: 'x', at: 100 },
  ])
  const across = applyCommands(one, addGuide(one, middle(one), 'y', 50, false))
  expect(across.pages[1]!.guides).toEqual([{ axis: 'y', at: 50 }])
  const everywhere = applyCommands(across, addGuide(across, middle(across), 'x', -76, true))
  expect(everywhere.guides?.all).toEqual([{ axis: 'x', at: 500 }])
  expect(guidesOn(everywhere, spreadsOf(everywhere)[5]!).map(({ at }) => at)).toEqual([-76, 500])
  expect(isBook(everywhere)).toBe(true)
  expect(isChange(wholeBook(everywhere))).toBe(true)
  const line = guidesOn(everywhere, middle(everywhere)).find(({ axis }) => axis === 'y')!
  const less = applyCommands(everywhere, removeGuide(everywhere, middle(everywhere), line))
  expect(guidesOn(less, middle(less)).map(({ axis }) => axis)).toEqual(['x', 'x', 'x'])
  const cleared = applyCommands(less, clearGuides(less, middle(less)))
  expect(guidesOn(cleared, middle(cleared))).toEqual([])
})
