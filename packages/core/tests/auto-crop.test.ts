import { expect, test } from 'vitest'
import {
  addObject,
  applyCommands,
  backgroundCrop,
  type Book,
  type Command,
  createEditor,
  dropPhotos,
  isBook,
  partCrop,
  type Photo,
  type PhotoAnalysis,
  type PhotoFrame,
  plainCrop,
  smartCrop,
} from '../src/index.ts'
import { bookWith, middle, photos } from './book-with-frames.ts'
import { photoFrame } from './sample-book.ts'

const [first, second] = photos as [Photo, Photo]
const analysis: PhotoAnalysis = {
  sharpness: 1,
  brightness: 0.5,
  lookalike: '',
  faces: [{ x: 0.8, y: 0.4, width: 0.1, height: 0.1 }],
  tones: { low: 0, high: 255, middle: 120, red: 1, blue: 1 },
}
const tall = { x: 20, y: 20, width: 80, height: 300 }
const saved = () => Promise.resolve({ saved: true, lowSpace: false } as const)
const frameOn = (book: Book, at = 0, page = 1) => book.pages[page]!.objects[at] as PhotoFrame
const wanted = (book: Book, photo: Photo, frame: PhotoFrame) =>
  smartCrop({ ...book.photos[photo.id]!, analysis }, frame)

function placed() {
  const editor = createEditor(bookWith([photoFrame(null, tall)]), saved)
  const { book } = editor.state().history
  editor.edit(dropPhotos(book, middle(book), [first.id], { x: 0, y: 0 }, frameOn(book).id).commands)
  expect(frameOn(editor.state().history.book).crop).toEqual(plainCrop)
  return editor
}

test('a photo placed before its analysis gets its smart crop later, with no new step', () => {
  const editor = placed()
  const { book } = editor.state().history
  editor.edit(addObject(book, middle(book), 'line').commands)
  const steps = editor.state().history.steps.length
  editor.changePhotosQuietly({ [first.id]: { analysis } })
  const now = () => editor.state().history.book
  const smart = wanted(now(), first, frameOn(now()))
  expect(smart).not.toEqual(plainCrop)
  expect(frameOn(now()).crop).toEqual(smart)
  expect(editor.state().history.steps).toHaveLength(steps)
  expect(isBook(now())).toBe(true)
  editor.undo()
  expect(frameOn(now()).crop).toEqual(smart)
  editor.undo()
  expect(frameOn(now()).photoId).toBeNull()
  editor.redo()
  expect(frameOn(now()).crop).toEqual(smart)
  editor.redo()
  expect(frameOn(now()).crop).toEqual(smart)
})

test('a crop changed by hand stays, also after undo and redo', () => {
  const editor = placed()
  const now = () => editor.state().history.book
  const crop = { ...plainCrop, x: 0.4, zoom: 1.5 }
  const { id } = frameOn(now())
  const pageId = now().pages[1]!.id
  editor.edit([{ type: 'changeObjects', pageId, objects: { [id]: { crop } } }])
  editor.changePhotosQuietly({ [first.id]: { analysis } })
  expect(frameOn(now()).crop).toEqual(crop)
  editor.undo()
  expect(frameOn(now()).crop).toEqual(wanted(now(), first, frameOn(now())))
  editor.redo()
  expect(frameOn(now()).crop).toEqual(crop)
})

test('a locked frame, a locked page and other photos keep their crop', () => {
  const frames = [
    photoFrame(first.id, { ...tall, locked: true }),
    photoFrame(second.id, { ...tall, x: 200 }),
  ]
  const start = bookWith(frames, [photoFrame(first.id, tall)])
  const editor = createEditor(
    applyCommands(start, [
      { type: 'changePage', pageId: start.pages[2]!.id, values: { locked: true } },
    ]),
    saved,
  )
  editor.changePhotosQuietly({ [first.id]: { analysis } })
  const { pages } = editor.state().history.book
  const crops = [...pages[1]!.objects, ...pages[2]!.objects].map(
    (frame) => 'crop' in frame && frame.crop,
  )
  expect(crops).toEqual([plainCrop, plainCrop, plainCrop])
})

test.each([false, true])('a photo behind the page follows its analysis, across %s', (isAcross) => {
  const start = bookWith([])
  const targets = isAcross ? [start.pages[1]!, start.pages[2]!] : [start.pages[1]!]
  const cropFor = (photo: Photo) =>
    targets.map((page) => backgroundCrop(start, page, photo, isAcross))
  const crops = cropFor(first)
  const editor = createEditor(start, saved)
  editor.edit(
    targets.map((page, index) => ({
      type: 'changePage' as const,
      pageId: page.id,
      values: {
        background: { kind: 'photo' as const, photoId: first.id, fade: 0.2, crop: crops[index]! },
      },
    })),
  )
  editor.changePhotosQuietly({ [first.id]: { analysis } })
  const { book } = editor.state().history
  const after = cropFor({ ...first, analysis })
  expect(after).not.toEqual(crops)
  for (const [index, { id }] of targets.entries()) {
    const page = book.pages.find((item) => item.id === id)
    expect(page?.background).toMatchObject({ crop: after[index] })
  }
})

const crops = (book: Book) => [frameOn(book, 0, 1).crop, frameOn(book, 0, 2).crop]
test.each(['frame', 'page'])('both halves of a photo wait while one %s is locked', (locked) => {
  const near = { ...analysis, faces: [{ x: 0.1, y: 0.02, width: 0.1, height: 0.1 }] }
  const empty = bookWith([])
  const { width } = empty.spec.trim
  const half = { x: 0, y: 20, width, height: 200 }
  const whole = { ...half, width: 2 * width }
  const frames = [0, width].map((x) =>
    photoFrame(first.id, {
      ...half,
      groupId: 'across',
      crop: partCrop(first, whole, { ...half, x }, plainCrop),
    }),
  )
  const start = bookWith([frames[0]!], [frames[1]!])
  const [left, right] = start.pages.slice(1)
  const lock: Command =
    locked === 'page'
      ? { type: 'changePage', pageId: right!.id, values: { locked: true } }
      : {
          type: 'changeObjects',
          pageId: right!.id,
          objects: { [right!.objects[0]!.id]: { locked: true } },
        }
  const after = (book: Book) => {
    const editor = createEditor(book, saved)
    editor.changePhotosQuietly({ [first.id]: { analysis: near } })
    return crops(editor.state().history.book)
  }
  expect(after(applyCommands(start, [lock]))).toEqual(crops(start))
  expect(after(start)).not.toEqual(crops(start))
  expect(left!.locked).toBe(false)
})

const behind = (from: Book) => from.pages.slice(1, 3).map(({ background }) => background)
test('a photo behind both pages waits while one page is locked', () => {
  const start = bookWith([])
  const targets = start.pages.slice(1, 3)
  const book = applyCommands(
    start,
    targets.map((page, index) => ({
      type: 'changePage',
      pageId: page.id,
      values: {
        locked: index === 1,
        background: {
          kind: 'photo',
          photoId: first.id,
          fade: 0,
          crop: backgroundCrop(start, page, first, true),
        },
      },
    })),
  )
  const editor = createEditor(book, saved)
  editor.changePhotosQuietly({ [first.id]: { analysis } })
  expect(behind(editor.state().history.book)).toEqual(behind(book))
})
