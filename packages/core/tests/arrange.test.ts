import { expect, test } from 'vitest'
import {
  align,
  applyCommands,
  bounds,
  carryCaptions,
  boxOf,
  changeOnSpread,
  type Command,
  corners,
  createEditor,
  distribute,
  fillWith,
  handlePoint,
  handles,
  matchSize,
  moveObjects,
  type PageObject,
  reorder,
  resizeBox,
  spreadObjects,
  stretch,
  turnObjects,
} from '../src/index.ts'
import { bookWith, middle } from './book-with-frames.ts'
import { type Random, randomFrom } from './random-edits.ts'
import { photoFrame, storyOf, textBox } from './sample-book.ts'

const frame = (x: number, y: number, width: number, height: number, change = {}) =>
  photoFrame(null, { x, y, width, height, ...change })
const free = { keep: false, fromCenter: false }

test('objects line up with the selection, a page or the safe area', () => {
  const objects = [frame(10, 10, 20, 20), frame(50, 40, 60, 30)]
  const [a, b] = objects.map(({ id }) => id) as [string, string]
  expect(align(objects, 'left')).toMatchObject({ [a]: { x: 10 }, [b]: { x: 10 } })
  expect(align(objects, 'right')).toMatchObject({ [a]: { x: 90 }, [b]: { x: 50 } })
  expect(align(objects, 'center')).toMatchObject({ [a]: { x: 50 }, [b]: { x: 30 } })
  expect(align(objects, 'top')).toMatchObject({ [a]: { y: 10 }, [b]: { y: 10 } })
  expect(align(objects, 'middle')).toMatchObject({ [a]: { y: 30 }, [b]: { y: 25 } })
  const page = { x: 0, y: 0, width: 576, height: 720 }
  expect(align(objects, 'bottom', page)).toMatchObject({ [a]: { y: 700 }, [b]: { y: 690 } })
})

test('a group lines up as one', () => {
  const objects = [
    frame(10, 0, 20, 20, { groupId: 'g' }),
    frame(40, 0, 20, 20, { groupId: 'g' }),
    frame(100, 0, 20, 20),
  ]
  expect(Object.values(align(objects, 'right')).map(({ x }) => x)).toEqual([70, 100, 100])
})

test('objects spread evenly or by an exact gap', () => {
  const objects = [frame(0, 0, 10, 10), frame(200, 0, 30, 10), frame(15, 0, 20, 10)]
  const xs = (gap?: number) =>
    Object.fromEntries(Object.entries(distribute(objects, 'x', gap)).map(([id, { x }]) => [id, x]))
  expect(xs()).toEqual({ [objects[0]!.id]: 0, [objects[2]!.id]: 95, [objects[1]!.id]: 200 })
  expect(xs(5)).toEqual({ [objects[0]!.id]: 0, [objects[2]!.id]: 15, [objects[1]!.id]: 40 })
})

test('others take the size of the first one selected, around their centers', () => {
  const objects = [frame(0, 0, 10, 20), frame(100, 100, 30, 40)]
  const id = objects[1]!.id
  expect(matchSize(objects, 'width')[id]).toEqual({ x: 110, y: 100, width: 10, height: 40 })
  expect(matchSize(objects, 'height')[id]).toEqual({ x: 100, y: 110, width: 30, height: 20 })
  expect(matchSize(objects, 'size')[id]).toEqual({ x: 110, y: 110, width: 10, height: 20 })
})

test('resizing holds the opposite corner still at every angle', () => {
  const random = randomFrom(3)
  for (let round = 0; round < 500; round += 1) {
    const box = {
      x: random() * 300,
      y: random() * 300,
      width: 5 + random() * 300,
      height: 5 + random() * 300,
      angle: random() * 360,
    }
    const handle = handles[Math.floor(random() * handles.length)]!
    const by = { x: random() * 600 - 300, y: random() * 600 - 300 }
    const opposite = handles[(handles.indexOf(handle) + 4) % 8]!
    for (const keep of [false, true]) {
      const next = { ...resizeBox(box, handle, by, { keep, fromCenter: false }), angle: box.angle }
      const [before, after] = [handlePoint(box, opposite), handlePoint(next, opposite)]
      expect(after.x).toBeCloseTo(before.x)
      expect(after.y).toBeCloseTo(before.y)
      expect(Math.min(next.width, next.height)).toBeGreaterThanOrEqual(4 - 1e-9)
      if (keep) expect(next.width / next.height).toBeCloseTo(box.width / box.height)
      const centered = resizeBox(box, handle, by, { keep, fromCenter: true })
      expect(centered.x + centered.width / 2).toBeCloseTo(box.x + box.width / 2)
      expect(centered.y + centered.height / 2).toBeCloseTo(box.y + box.height / 2)
    }
  }
})

test('a corner follows the pointer', () => {
  const box = { x: 0, y: 0, width: 100, height: 50, angle: 30 }
  const next = { ...resizeBox(box, { x: 1, y: 1 }, { x: 12, y: 30 }, free), angle: 30 }
  expect(corners(next)[2]!.x).toBeCloseTo(corners(box)[2]!.x + 12)
  expect(corners(next)[2]!.y).toBeCloseTo(corners(box)[2]!.y + 30)
})

test('several objects stretch and turn together', () => {
  const objects = [frame(0, 0, 10, 10), frame(90, 90, 10, 10), frame(40, 10, 20, 40, { angle: 90 })]
  const to = { x: 0, y: 0, width: 200, height: 100 }
  const stretched = stretch(objects, { x: 0, y: 0, width: 100, height: 100 }, to)
  const next = objects.map((object) => ({ ...object, ...stretched[object.id] }))
  expect(boxOf(next)).toEqual(to)
  expect(bounds(next[2]!)).toMatchObject({ width: 80, height: 20 })
  const turned = turnObjects([frame(0, 0, 10, 20)], { x: 100, y: 10 }, 90)
  const [values] = Object.values(turned)
  expect(values?.angle).toBe(90)
  expect(values?.x).toBeCloseTo(95)
  expect(values?.y).toBeCloseTo(-95)
})

test('layers move one step at a time or all the way', () => {
  const objects = ['a', 'b', 'c', 'd'].map((id) => frame(0, 0, 9, 9, { id }))
  const book = bookWith(objects)
  const order = (ids: string[], step: Parameters<typeof reorder>[2]) =>
    applyCommands(book, reorder(book.pages[1]!, ids, step))
      .pages[1]!.objects.map(({ id }) => id)
      .join('')
  expect(order(['b'], 'forward')).toBe('acbd')
  expect(order(['c'], 'backward')).toBe('acbd')
  expect(order(['a', 'c'], 'forward')).toBe('bdac')
  expect(order(['b', 'd'], 'backward')).toBe('bdac')
  expect(order(['a'], 'front')).toBe('bcda')
  expect(order(['d'], 'back')).toBe('dabc')
  expect(reorder(book.pages[1]!, ['d'], 'forward')).toEqual([])
})

test('an object dropped over the other page moves there with its story and caption', () => {
  const story = storyOf('Low tide')
  const caption = { ...textBox(story.id), x: 400, y: 200, width: 100, height: 20 }
  const photo = frame(400, 50, 100, 100, { captionId: caption.id })
  const empty = bookWith([])
  const book = applyCommands(empty, [
    { type: 'putStories', stories: [story] },
    { type: 'addObjects', pageId: empty.pages[1]!.id, objects: [photo, caption] },
  ])
  const spread = middle(book)
  const objects = spreadObjects(book, spread).map(({ object }) => object)
  expect(objects[0]!.x).toBe(-176)
  const next = applyCommands(
    book,
    changeOnSpread(book, spread, moveObjects(objects, { x: 200, y: 0 })),
  )
  expect(next.pages[1]!.objects).toEqual([])
  expect(next.pages[2]!.objects).toMatchObject([
    { id: photo.id, x: 24, captionId: caption.id },
    { id: caption.id, x: 24 },
  ])
  expect(next.stories[story.id]).toEqual(story)
  const alone = changeOnSpread(book, spread, moveObjects([objects[1]!], { x: 200, y: 0 }))
  expect(applyCommands(book, alone).pages[1]!.objects).toHaveLength(2)
})

const steps: ((objects: PageObject[], random: Random) => Command[])[] = [
  (objects, random) => [
    {
      type: 'groupObjects',
      pageId: '',
      objectIds: objects.filter(() => random() < 0.5).map(({ id }) => id),
      groupId: random() < 0.7 ? 'group' : null,
    },
  ],
  (objects, random) => [
    {
      type: 'changeObjects',
      pageId: '',
      objects: moveObjects(objects, { x: random() * 50, y: random() * 50 }),
    },
  ],
  (objects, random) => [
    {
      type: 'changeObjects',
      pageId: '',
      objects: turnObjects(objects, { x: 200, y: 200 }, random() * 90),
    },
  ],
]

test('grouping, moving and turning are undone and redone exactly', () => {
  const random = randomFrom(11)
  const editor = createEditor(
    bookWith([frame(1.1, 2.2, 30.3, 40.4), frame(5, 6, 70, 80), frame(9, 9, 9, 9)]),
    () => Promise.resolve({ saved: true, lowSpace: false }),
  )
  const seen = [editor.state().history.book]
  while (seen.length < 120) {
    const page = editor.state().history.book.pages[1]!
    const commands = steps[Math.floor(random() * steps.length)]!(page.objects, random)
    if (editor.edit(commands.map((command) => ({ ...command, pageId: page.id }) as Command))) {
      seen.push(editor.state().history.book)
    }
  }
  for (const book of seen.toReversed().slice(1)) {
    editor.undo()
    expect(editor.state().history.book).toEqual(book)
  }
  for (const book of seen.slice(1)) {
    editor.redo()
    expect(editor.state().history.book).toEqual(book)
  }
})

test('a photo that fills the spread stays behind the others when it is nudged', () => {
  const wide = frame(10, 10, 50, 50)
  const [left, right] = [frame(20, 300, 100, 100), frame(20, 300, 100, 100)]
  const start = bookWith([left, wide], [right])
  let book = applyCommands(start, fillWith(start, middle(start), wide.id, 'spread'))
  for (const by of [1, 1, -1, -1, -1]) {
    const now = spreadObjects(book, middle(book)).find(({ object }) => object.id === wide.id)!
    const moves = moveObjects([now.object], { x: by, y: 0 })
    book = applyCommands(book, changeOnSpread(book, middle(book), moves))
    expect(book.pages[1]!.objects.map(({ id }) => id)).toEqual([wide.id, left.id])
    expect(book.pages[2]!.objects.map(({ id }) => id)).toEqual([right.id])
  }
  const gone = moveObjects(
    spreadObjects(book, middle(book))
      .map(({ object }) => object)
      .filter(({ id }) => id === wide.id),
    { x: 700, y: 0 },
  )
  book = applyCommands(book, changeOnSpread(book, middle(book), gone))
  expect(book.pages[2]!.objects.map(({ id }) => id)).toEqual([wide.id, right.id])
})

test('a linked caption goes along when its photo is moved, and stays when it is resized', () => {
  const words = { ...textBox('words'), x: 10, y: 120 }
  const photo = frame(10, 10, 100, 100, { captionId: words.id })
  expect(
    carryCaptions([photo, words], align([photo], 'left', boxOf([frame(60, 0, 9, 9)]))),
  ).toEqual({ [photo.id]: { x: 60, y: 10 }, [words.id]: { x: 60, y: 120 } })
  const resized = { [photo.id]: { x: 0, y: 0, width: 50, height: 50 } }
  expect(carryCaptions([photo, words], resized)).toEqual(resized)
  const locked = { ...words, locked: true }
  expect(Object.keys(carryCaptions([photo, locked], moveObjects([photo], { x: 1, y: 1 })))).toEqual(
    [photo.id],
  )
})
