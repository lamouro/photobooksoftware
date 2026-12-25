import { readFile } from 'node:fs/promises'
import {
  applyCommands,
  blankPage,
  type Book,
  type Command,
  type CoverType,
  createEditor,
  bleedBox,
  coverGeometry,
  coverSheet,
  spineEstimate,
} from '@photobook/core'
import { describePage } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import {
  applyLayout,
  changeSpec,
  findLayout,
  type Layout,
  layouts,
  paintPanel,
  shrinkToFit,
  spineText,
  withCover,
} from '../src/index.ts'
import { profile, sampleBook, shapes } from './samples.ts'

const covers = ['softcover', 'hardcover', 'dustjacket', 'layflat'] as const
const layoutOf = (id: string) => findLayout(layouts, id) as Layout
const run = (book: Book, commands: Command[]) => applyCommands(book, commands)
const color = { space: 'rgb', r: 10, g: 90, b: 90 } as const
const fonts = new Fonts()
await fonts.load(sampleBook().styles, [], (file) => readFile(`packages/text/fonts/${file}`))

const entered = (cover: CoverType) =>
  sampleBook({
    ...shapes.portrait,
    cover,
    profile: {
      ...profile,
      exportedCover: { width: 1800, height: 815 },
      spineWidth: 31,
      flapWidth: 240,
      hingeWidth: 20,
      coverWrap: 50,
      enteredFor: { pages: 20, paper: 'standard' },
    },
  })

const designed = (
  cover: CoverType = 'softcover',
  start = sampleBook({ ...shapes.portrait, cover }),
) => {
  let book = start
  book = run(
    book,
    applyLayout(book, book.cover.id, layoutOf('cover-framed'), { photoIds: ['photo-0'] }).commands,
  )
  return run(book, paintPanel(book, 'back', { kind: 'color', color }))
}
const objectsOf = (book: Book) => book.cover.objects
const named = (book: Book, name: string) => objectsOf(book).find((object) => object.name === name)

test('every cover type comes out at exactly the size entered', () => {
  for (const cover of covers) {
    const book = entered(cover)
    const { panels, measurements, sheet } = coverGeometry(book)
    const whole = bleedBox(sheet)
    expect(whole.width).toBeCloseTo(1800, 9)
    expect(whole.height).toBeCloseTo(815, 9)
    expect(panels.spine.width).toBe(31)
    expect(panels.front.width).toBeCloseTo(panels.back.width, 9)
    expect(measurements).toBe('entered')
    const drawing = describePage(book, book.cover, fonts, coverSheet(book))
    expect(bleedBox(drawing)).toEqual(whole)
  }
})

test('without numbers the size is an estimate, and impossible numbers are named', () => {
  const book = sampleBook()
  expect(coverGeometry(book).measurements).toBe('estimate')
  expect(coverGeometry(book).panels.spine.width).toBe(
    spineEstimate({ cover: 'softcover', paper: 'standard' }, 20),
  )
  const wrong = entered('dustjacket')
  wrong.spec = {
    ...wrong.spec,
    profile: { ...wrong.spec.profile, exportedCover: { width: 500, height: 815 } },
  }
  expect(coverGeometry(wrong).measurements).toBe('impossible')
})

test('changing the page count moves only the spine', () => {
  for (const cover of covers) {
    for (const start of [designed(cover), designed(cover, entered(cover))]) {
      const book = run(start, paintPanel(start, 'spine', { kind: 'color', color }))
      const from = coverGeometry(book)
      const pages = Array.from({ length: 60 }, () => blankPage())
      const next = run(book, withCover(book, [{ type: 'addPages', at: 20, pages }]))
      const to = coverGeometry(next)
      expect(to.panels.spine.width).toBeGreaterThan(from.panels.spine.width)
      expect(to.panels.front.width).toBeCloseTo(from.panels.front.width, 9)
      if (book.spec.profile.enteredFor) expect(to.measurements).toBe('outOfDate')
      for (const [index, object] of objectsOf(book).entries()) {
        const moved = objectsOf(next)[index]
        if (!moved) throw new Error('An object went missing')
        const isSpine = object.name === 'Background of the spine'
        const isBack = object.name === 'Background of the back'
        const by = isBack || isSpine ? 0 : to.panels.front.x - from.panels.front.x
        expect(moved.x).toBeCloseTo(object.x + by, 6)
        expect(moved.width).toBeCloseTo(isSpine ? to.panels.spine.width : object.width, 6)
        expect([moved.y, moved.height]).toEqual([object.y, object.height])
      }
      const back = run(
        next,
        withCover(next, [{ type: 'deletePages', pageIds: pages.map(({ id }) => id) }]),
      )
      for (const [index, object] of objectsOf(book).entries()) {
        expect(objectsOf(back)[index]?.x).toBeCloseTo(object.x, 6)
      }
    }
  }
})

test('a photo across the whole sheet stretches with the spine', () => {
  let book = sampleBook()
  const wrap = applyLayout(book, book.cover.id, layoutOf('cover-wraparound'), {
    photoIds: ['photo-0'],
  })
  book = run(book, wrap.commands)
  const pages = Array.from({ length: 100 }, () => blankPage())
  const next = run(book, withCover(book, [{ type: 'addPages', at: 0, pages }]))
  const photo = objectsOf(next).find(({ kind }) => kind === 'photo')
  const whole = bleedBox(coverSheet(next))
  expect(photo?.x).toBeCloseTo(whole.x)
  expect(photo?.width).toBeCloseTo(whole.width)
})

test('changing the cover type keeps the front, and flap words return', () => {
  let book = designed('dustjacket')
  const { panels } = coverGeometry(book)
  const note = { id: 'flap', paragraphs: [{ styleId: 'body', runs: [{ text: 'About us' }] }] }
  const box = objectsOf(book).find(({ kind }) => kind === 'text')
  if (box?.kind !== 'text') throw new Error('No words')
  const flap = {
    ...box,
    id: 'flap-box',
    storyId: 'flap',
    x: panels.frontFlap.x + 20,
    width: 150,
    y: 90,
  }
  book = run(book, [
    { type: 'putStories', stories: [note] },
    { type: 'addObjects', pageId: book.cover.id, objects: [flap] },
  ])
  const soft = run(book, changeSpec(book, { cover: 'softcover' }))
  const hidden = objectsOf(soft).find(({ id }) => id === 'flap-box')
  expect(hidden?.hidden).toBe(true)
  expect(soft.stories.flap).toEqual(note)
  const back = named(soft, 'Background of the back')
  const { sheet, panels: now } = coverGeometry(soft)
  expect(back).toMatchObject({ x: -sheet.bleed.left, y: -sheet.bleed.top })
  expect((back?.x ?? 0) + (back?.width ?? 0)).toBeCloseTo(now.back.width)
  const again = run(soft, changeSpec(soft, { cover: 'dustjacket' }))
  expect(objectsOf(again).find(({ id }) => id === 'flap-box')).toMatchObject({
    hidden: false,
    width: 150,
  })
  for (const [index, object] of objectsOf(book).entries()) {
    expect(objectsOf(again)[index]?.x).toBeCloseTo(object.x, 6)
    expect(objectsOf(again)[index]?.width).toBeCloseTo(object.width, 6)
  }
})

test('every change of cover is one undo step', () => {
  const book = designed()
  const editor = createEditor(book, () => Promise.resolve({ saved: true, lowSpace: false }))
  editor.edit(changeSpec(book, { cover: 'dustjacket' }), {})
  editor.undo()
  expect(editor.state().history.book.cover).toEqual(book.cover)
})

const withSpine = (width: number, title = 'A Summer by the Sea') => {
  const book = sampleBook({ ...shapes.portrait, profile: { ...profile, spineWidth: width } })
  return { ...book, title, subtitle: 'August 2024' }
}

test('spine words read down or up, stay in the spine and are replaced, not added twice', () => {
  for (const direction of ['down', 'up'] as const) {
    let book = withSpine(30)
    for (let round = 0; round < 2; round++) {
      const { commands, leftOff } = spineText(book, fonts, { direction })
      expect(leftOff).toBeNull()
      book = run(book, commands)
    }
    expect(objectsOf(book)).toHaveLength(3)
    const { panels } = coverGeometry(book)
    const middles = objectsOf(book).map((object) => {
      expect(object.angle).toBe(direction === 'down' ? 90 : 270)
      expect(object.x + object.width / 2).toBeCloseTo(panels.spine.x + 15)
      expect(object.height).toBeLessThanOrEqual(30)
      return object.y + object.height / 2
    })
    expect(middles).toEqual(middles.toSorted((a, b) => (direction === 'down' ? a - b : b - a)))
  }
})

test('narrow spines carry no words unless asked, and words below 6 points are left off', () => {
  expect(spineText(withSpine(17.9), fonts)).toEqual({ commands: [], leftOff: 'narrow' })
  expect(spineText(withSpine(18), fonts).leftOff).toBeNull()
  expect(spineText(withSpine(17.9), fonts, { force: true }).leftOff).toBeNull()
  expect(spineText(withSpine(12), fonts, { force: true }).leftOff).toBe('small')
  expect(spineText(withSpine(30, 'Long '.repeat(60)), fonts).leftOff).toBe('small')
})

test('words that are too long for their box are made smaller until they fit', () => {
  const book = {
    ...sampleBook(shapes.square),
    title: 'A rather long title for a small square book about the sea',
  }
  const { commands } = applyLayout(book, book.cover.id, layoutOf('cover-framed'), {
    photoIds: ['photo-0'],
  })
  const laid = run(book, commands)
  const isCut = (from: Book) =>
    describePage(from, from.cover, fonts, coverSheet(from)).items.some(
      ({ kind }) => kind === 'overflow',
    )
  expect(isCut(laid)).toBe(true)
  expect(isCut(run(laid, shrinkToFit(laid, laid.cover.id, fonts)))).toBe(false)
})

test.each(covers)('an entered %s cover keeps its exact size without a spine width', (cover) => {
  const book = entered(cover)
  const { spec } = book
  const open = { ...book, spec: { ...spec, profile: { ...spec.profile, spineWidth: null } } }
  const { width, height } = bleedBox(coverSheet(open))
  expect([width, height]).toEqual([expect.closeTo(1800), expect.closeTo(815)])
  expect(coverGeometry(open)).toMatchObject({ measurements: 'estimate' })
  expect(coverGeometry(open).panels.spine.width).toBeCloseTo(
    spineEstimate(open.spec, open.pages.length),
  )
})

test('a new cover type asks for its own cover numbers', () => {
  const book = entered('softcover')
  expect(coverGeometry(book).measurements).toBe('entered')
  const hard = run(book, changeSpec(book, { cover: 'hardcover' }))
  expect(coverGeometry(hard).measurements).toBe('estimate')
  expect(hard.spec.profile).toMatchObject({ exportedCover: null, enteredFor: null })
  const premium = run(book, changeSpec(book, { paper: 'premium' }))
  expect(coverGeometry(premium).measurements).toBe('outOfDate')
})
