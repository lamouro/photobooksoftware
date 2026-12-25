import { expect, test } from 'vitest'
import {
  resizableSizes,
  applyCommands,
  blankPage,
  type Book,
  createBook,
  fitChoices,
  includedProfiles,
  insideMargin,
  isBook,
  makeSpec,
  pageLimits,
  papersFor,
  safeBox,
  sizeOf,
  spineEstimate,
  textArea,
  toPoints,
  tradeSizes,
} from '../src/index.ts'

const [profile] = includedProfiles
const trade = (change: Partial<Parameters<typeof makeSpec>[0]> = {}) =>
  makeSpec({
    size: 'trade-6x9',
    cover: 'softcover',
    paper: 'standard',
    profile: profile!,
    ...change,
  })
const inches = (points: number) => Number((points / 72).toFixed(3))
const bookOf = (count: number, spec = trade()): Book => ({
  ...createBook(spec),
  pages: Array.from({ length: count }, (_, order) => ({ ...blankPage(), order })),
})

test('trade books come in three sizes with their own covers and paper', () => {
  expect(tradeSizes.map(({ trim }) => [inches(trim.width), inches(trim.height)])).toEqual([
    [5, 8],
    [6, 9],
    [8, 10],
  ])
  expect(resizableSizes).toHaveLength(9)
  for (const { id, covers } of tradeSizes) {
    expect(covers).toEqual(['softcover', 'hardcover', 'dustjacket'])
    expect(papersFor('softcover', id)).toEqual(['standard'])
    expect(sizeOf(id).id).toBe(id)
  }
  expect(() => trade({ cover: 'layflat', paper: 'layflat' })).toThrow('layflat')
  expect(() => trade({ paper: 'premium' })).toThrow('premium')
  expect(fitChoices({ size: 'trade-5x8', cover: 'layflat', paper: 'layflat' })).toMatchObject({
    cover: 'softcover',
    paper: 'standard',
  })
})

test('a trade book holds 24 to 480 pages', () => {
  expect(pageLimits(trade())).toMatchObject({ least: 24, most: 480 })
  const book = createBook(trade())
  expect(book.pages).toHaveLength(24)
  expect(isBook(book)).toBe(true)
  const add = (count: number) => () =>
    applyCommands(book, [
      { type: 'addPages', at: 24, pages: Array.from({ length: count }, () => blankPage()) },
    ])
  expect(add(456)().pages).toHaveLength(480)
  expect(add(458)).toThrow('A trade book holds up to 480 pages')
})

test('black and white inside is kept for trade books and for no other', () => {
  expect(trade({ inside: 'mono' }).inside).toBe('mono')
  expect(trade({ inside: 'color' })).not.toHaveProperty('inside')
  expect(trade({ size: '8x10', inside: 'mono' })).not.toHaveProperty('inside')
  expect(isBook(createBook(trade({ inside: 'mono' })))).toBe(true)
})

test.each([
  [24, 0.375],
  [150, 0.375],
  [152, 0.5],
  [300, 0.5],
  [302, 0.625],
  [480, 0.625],
])('at %i pages the margin at the fold is %f in', (count, margin) => {
  const book = bookOf(count)
  expect(inches(insideMargin(book))).toBe(margin)
  const [right, left] = book.pages.map((page) => ({
    text: textArea(book, page),
    safe: safeBox(book, page),
  }))
  const { width, height } = book.spec.trim
  expect(inches(right!.text.x)).toBe(margin + 0.25)
  expect(inches(left!.text.x)).toBe(0.5)
  for (const { text } of [right!, left!]) {
    expect(inches(text.width)).toBe(Number((6 - margin - 0.75).toFixed(3)))
    expect(inches(text.y)).toBe(0.75)
    expect(inches(height - text.y - text.height)).toBe(0.75)
  }
  expect(inches(width - left!.text.x - left!.text.width)).toBe(margin + 0.25)
  expect(inches(left!.safe.x + left!.safe.width)).not.toBe(inches(right!.safe.x))
})

test('photo books keep one margin on every side', () => {
  const book = bookOf(200, trade({ size: '8x10' }))
  expect(insideMargin(book)).toBe(profile!.safeMargin)
})

const spine = (pages: number, cover: 'softcover' | 'hardcover') =>
  spineEstimate(trade({ cover }), pages)

test('the spine grows with the pages, and a hard cover adds its boards', () => {
  expect(spine(200, 'softcover')).toBeCloseTo(toPoints(200 * 0.002252, 'in'))
  expect(spine(200, 'hardcover') - spine(200, 'softcover')).toBeCloseTo(toPoints(0.187, 'in'))
})
