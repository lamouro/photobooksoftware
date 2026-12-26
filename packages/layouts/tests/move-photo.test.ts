import {
  applyCommands,
  type Book,
  type Command,
  edit,
  type Id,
  isBook,
  type Page,
  type PhotoFrame,
  startHistory,
  undo,
} from '@photobook/core'
import { expect, test } from 'vitest'
import {
  applyLayout,
  changePhotoCount,
  draftBook,
  findLayout,
  layouts,
  movePhoto,
  photoCount,
  photoSlots,
  placeOnPage,
  usualChoices,
} from '../src/index.ts'
import { pageId, sampleBook, samplePhoto, shapes } from './samples.ts'

const photos = Array.from({ length: 80 }, (_, index) => samplePhoto(index))
const framesOn = (page: Page): PhotoFrame[] =>
  page.objects.filter((object) => object.kind === 'photo')
const pageOf = (book: Book, index: number): Page => book.pages[index]!
const box = ({ id, x, y, width, height }: PhotoFrame) => ({ id, x, y, width, height })
const heldOn = (book: Book, index: number): Id[] =>
  framesOn(pageOf(book, index)).flatMap(({ photoId }) => photoId ?? [])
const sorted = (ids: Id[]) => ids.toSorted()

function drafted(perPage: number[]): Book {
  const book = sampleBook(shapes.portrait, photos)
  const { commands } = draftBook(book, {
    ...usualChoices,
    into: 'replace',
    chapters: 'none',
    perPage,
    photoIds: photos.slice(0, 60).map(({ id }) => id),
  })
  return applyCommands(book, commands)
}

function inOneStep(book: Book, commands: Command[]): Book {
  const history = edit(startHistory(book), commands, { name: 'Move photo' })
  expect(isBook(history.book)).toBe(true)
  expect(undo(history).book).toEqual(book)
  return history.book
}

const move = (book: Book, from: number, to: number, index = 0) =>
  inOneStep(
    book,
    movePhoto(book, framesOn(pageOf(book, from))[index]!.id, pageId(book, to), layouts),
  )

const everywhere = (book: Book) => book.pages.flatMap((_, index) => heldOn(book, index))
const trays = (book: Book) => book.pages.flatMap(({ tray }) => tray ?? [])
const lock = (book: Book, index: number) =>
  applyCommands(book, [
    { type: 'changePage', pageId: pageId(book, index), values: { locked: true } },
  ])

test('a full page grows by one, the page left closes up, and nothing is lost', () => {
  const book = drafted([3])
  for (const to of [2, 4, 7]) {
    const moved = heldOn(book, 1)[1]!
    const next = move(book, 1, to, 1)
    expect(sorted(heldOn(next, to))).toEqual(sorted([...heldOn(book, to), moved]))
    expect(sorted(heldOn(next, 1))).toEqual(sorted(heldOn(book, 1).filter((id) => id !== moved)))
    expect(photoCount(next, pageOf(next, to))).toBe(4)
    expect(photoCount(next, pageOf(next, 1))).toBe(2)
    expect(sorted(everywhere(next))).toEqual(sorted(everywhere(book)))
    expect(trays(next)).toEqual(trays(book))
  }
})

test('the first empty frame takes the photo, and the page keeps its arrangement', () => {
  const start = drafted([3])
  const [first, second] = framesOn(pageOf(start, 4))
  const book = applyCommands(start, [
    {
      type: 'changeObjects',
      pageId: pageId(start, 4),
      objects: { [first!.id]: { photoId: null }, [second!.id]: { photoId: null } },
    },
  ])
  const moved = heldOn(book, 1)[0]!
  const next = move(book, 1, 4)
  expect(framesOn(pageOf(next, 4)).map(box)).toEqual(framesOn(pageOf(book, 4)).map(box))
  expect(framesOn(pageOf(next, 4)).map(({ photoId }) => photoId)).toEqual([
    moved,
    null,
    framesOn(pageOf(book, 4))[2]!.photoId,
  ])
})

test('the look of a photo goes with it to a new place', () => {
  const start = drafted([2])
  const frame = framesOn(pageOf(start, 1))[0]!
  const look = { ...frame.look, filter: 'mono' as const }
  const book = applyCommands(start, [
    { type: 'changeObjects', pageId: pageId(start, 1), objects: { [frame.id]: { look } } },
  ])
  const arrived = framesOn(pageOf(move(book, 1, 4), 4)).find(
    ({ photoId }) => photoId === frame.photoId,
  )
  expect(arrived?.look.filter).toBe('mono')
})

const typedOn = (book: Book, index: number) =>
  pageOf(book, index)
    .objects.flatMap((object) => (object.kind === 'text' ? [object.storyId] : []))
    .flatMap((id) => book.stories[id]?.paragraphs ?? [])
    .flatMap(({ runs }) => runs.flatMap((run) => ('text' in run && run.text ? [run.text] : [])))
    .toSorted()

test('both pages keep their text, also when the last photo leaves', () => {
  const plain = drafted([1])
  const story = findLayout(layouts, 'one-story')!
  let book = plain
  for (const at of [3, 6]) {
    book = applyCommands(book, applyLayout(book, pageId(book, at), story).commands)
    const ids = pageOf(book, at).objects.flatMap((object) =>
      object.kind === 'text' ? [object.storyId] : [],
    )
    const stories = ids.map((id, index) => ({
      id,
      paragraphs: [{ styleId: 'body', runs: [{ text: `Words ${at} ${index}` }] }],
    }))
    book = applyCommands(book, [{ type: 'putStories', stories }])
  }
  const next = move(book, 3, 6)
  expect(typedOn(book, 3).length).toBeGreaterThan(0)
  expect(typedOn(next, 3)).toEqual(typedOn(book, 3))
  expect(typedOn(next, 6)).toEqual(typedOn(book, 6))
  expect(framesOn(pageOf(next, 3))).toEqual([])
  expect(heldOn(next, 6)).toHaveLength(2)
})

test('every count grows by one, past the largest layout too', () => {
  const most = Math.max(
    ...layouts.filter(({ kind }) => kind === 'page').map((layout) => photoSlots(layout).length),
  )
  for (let count = 1; count <= most; count += 1) {
    const start = drafted([2])
    const book = applyCommands(start, changePhotoCount(start, pageId(start, 4), count, layouts))
    const held = heldOn(book, 4)
    const moved = heldOn(book, 1)[0]!
    expect(sorted(heldOn(move(book, 1, 4), 4)), `${count}`).toEqual(sorted([...held, moved]))
    const back = inOneStep(
      book,
      movePhoto(book, framesOn(pageOf(book, 4))[0]!.id, pageId(book, 1), layouts),
    )
    expect(heldOn(back, 4), `${count}`).toHaveLength(held.length - 1)
  }
})

test('a photo across the fold leaves both pages', () => {
  const book = drafted([1])
  const frame = framesOn(pageOf(book, 1))[0]!
  const layout = layouts.find((item) => item.kind === 'spread' && photoSlots(item).length === 1)!
  const across = applyCommands(
    book,
    applyLayout(book, pageId(book, 1), layout, { photoIds: [frame.photoId!] }).commands,
  )
  const halves = framesOn(pageOf(across, 1)).filter(({ photoId }) => photoId === frame.photoId)
  expect(halves[0]?.groupId).toBeTruthy()
  const next = inOneStep(across, movePhoto(across, halves[0]!.id, pageId(across, 6), layouts))
  expect(heldOn(next, 6)).toContain(frame.photoId)
  expect([...heldOn(next, 1), ...heldOn(next, 2)]).not.toContain(frame.photoId)
})

test('a photo from the cover leaves an empty frame there', () => {
  const start = drafted([2])
  const cover = layouts.find(({ kind, slots }) => kind === 'cover' && slots.length > 1)!
  const { commands } = applyLayout(start, start.cover.id, cover, { photoIds: ['photo-70'] })
  const book = applyCommands(start, commands)
  const frame = framesOn(book.cover).find(({ photoId }) => photoId === 'photo-70')!
  const next = inOneStep(book, movePhoto(book, frame.id, pageId(book, 3), layouts))
  expect(framesOn(next.cover).find(({ id }) => id === frame.id)?.photoId).toBeNull()
  expect(heldOn(next, 3)).toContain('photo-70')
})

test('locked pages, locked frames and the same page change nothing', () => {
  const book = drafted([2])
  const frame = framesOn(pageOf(book, 1))[0]!
  const to = pageId(book, 4)
  expect(movePhoto(lock(book, 1), frame.id, to, layouts)).toEqual([])
  expect(movePhoto(lock(book, 4), frame.id, to, layouts)).toEqual([])
  expect(movePhoto(book, frame.id, pageId(book, 1), layouts)).toEqual([])
  expect(placeOnPage(lock(book, 4), to, ['photo-70'], layouts)).toEqual([])
  const held = applyCommands(book, [
    { type: 'changeObjects', pageId: pageId(book, 1), objects: { [frame.id]: { locked: true } } },
  ])
  expect(movePhoto(held, frame.id, to, layouts)).toEqual([])
})

test('photos of another book change nothing, and the others still arrive', () => {
  const book = drafted([3])
  const place = (ids: Id[]) => placeOnPage(book, pageId(book, 4), ids, layouts)
  expect(place(['photo-of-another-book'])).toEqual([])
  const next = inOneStep(book, place(['photo-of-another-book', 'photo-70']))
  expect(sorted(heldOn(next, 4))).toEqual(sorted([...heldOn(book, 4), 'photo-70']))
  expect(photoCount(next, pageOf(next, 4))).toBe(4)
})

test('photos from the library fill empty frames first, then the page grows', () => {
  const start = drafted([3])
  const [first] = framesOn(pageOf(start, 4))
  const book = applyCommands(start, [
    {
      type: 'changeObjects',
      pageId: pageId(start, 4),
      objects: { [first!.id]: { photoId: null } },
    },
    { type: 'changePage', pageId: pageId(start, 9), values: { tray: ['photo-70', 'photo-73'] } },
  ])
  const ids = ['photo-70', 'photo-71', 'photo-72']
  const next = inOneStep(book, placeOnPage(book, pageId(book, 4), ids, layouts))
  expect(sorted(heldOn(next, 4))).toEqual(sorted([...heldOn(book, 4), ...ids]))
  expect(photoCount(next, pageOf(next, 4))).toBe(5)
  expect(pageOf(next, 9).tray).toEqual(['photo-73'])
})
