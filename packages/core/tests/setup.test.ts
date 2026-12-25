import { expect, test } from 'vitest'
import {
  applyCommands,
  blankPage,
  type Book,
  bookSizes,
  coverMeasurements,
  createBook,
  duplicateProfile,
  exportedPage,
  fitChoices,
  includedProfiles,
  isSpec,
  makeSpec,
  pageCountProblem,
  type Paper,
  papersFor,
  readProfile,
  type SizeId,
  spineEstimate,
  writeProfile,
} from '../src/index.ts'

const profile = includedProfiles[0]!
const pairs = bookSizes.flatMap(({ id: size, covers }) =>
  covers.flatMap((cover) => papersFor(cover).map((paper) => ({ size, cover, paper }))),
)
const mostPages = (size: SizeId, paper: Paper) =>
  size === '5x5' ? 80 : { standard: 440, premium: 240, layflat: 110 }[paper]
const withPages = (book: Book, count: number): Book => ({
  ...book,
  pages: Array.from({ length: count }, (_, order) => ({ ...blankPage(), order })),
})

test.each(pairs)('$size $cover $paper allows only legal page counts', ({ size, cover, paper }) => {
  const spec = makeSpec({ size, cover, paper, profile })
  expect(isSpec(spec)).toBe(true)
  const book = createBook(spec)
  const most = mostPages(size, paper)
  expect(book.pages).toHaveLength(20)
  for (let count = 0; count <= 450; count += 1) {
    const isLegal = count >= 20 && count <= most && count % 2 === 0
    expect(pageCountProblem(withPages(book, count)) === null, `${count} pages`).toBe(isLegal)
  }
  const full = withPages(book, most)
  const add = (count: number) => () =>
    applyCommands(full, [
      { type: 'addPages', at: 2, pages: Array.from({ length: count }, () => blankPage()) },
    ])
  expect(add(2)).toThrow(`holds up to ${most} pages`)
  expect(add(1)).toThrow()
})

test('every shape offers only the covers in the plan', () => {
  expect(Object.fromEntries(bookSizes.map(({ id, covers }) => [id, covers.length]))).toEqual({
    '5x5': 1,
    '7x7': 4,
    '8x10': 4,
    '10x8': 4,
    '12x12': 3,
    '13x11': 3,
  })
  expect(pairs).toHaveLength(2 + 3 * 7 + 2 * 5)
  expect(() => makeSpec({ size: '5x5', cover: 'hardcover', paper: 'standard', profile })).toThrow(
    'no hardcover cover',
  )
  expect(() => makeSpec({ size: '7x7', cover: 'softcover', paper: 'layflat', profile })).toThrow(
    'no layflat paper',
  )
})

test('changing the size keeps the choices that still exist', () => {
  expect(fitChoices({ size: '12x12', cover: 'softcover', paper: 'premium' })).toEqual({
    size: '12x12',
    cover: 'hardcover',
    paper: 'premium',
  })
  expect(fitChoices({ size: '5x5', cover: 'layflat', paper: 'layflat' })).toEqual({
    size: '5x5',
    cover: 'softcover',
    paper: 'standard',
  })
})

test('the exported page is an estimate until it is entered', () => {
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile })
  expect(exportedPage(spec)).toEqual({ width: 585, height: 738, isEstimate: true })
  const entered = { ...profile, exportedPage: { width: 600, height: 740 } }
  expect(exportedPage({ ...spec, profile: entered })).toEqual({
    width: 600,
    height: 740,
    isEstimate: false,
  })
})

test('cover measurements go out of date with the page count or the paper', () => {
  const measured = {
    ...profile,
    exportedCover: { width: 1300, height: 760 },
    spineWidth: 20,
    enteredFor: { pages: 20, paper: 'standard' as const },
  }
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: measured })
  const book = createBook(spec)
  expect(coverMeasurements(book)).toBe('current')
  expect(coverMeasurements(withPages(book, 22))).toBe('outOfDate')
  expect(coverMeasurements({ ...book, spec: { ...spec, paper: 'premium' } })).toBe('outOfDate')
  expect(coverMeasurements({ ...book, spec: { ...spec, profile } })).toBe('missing')
})

const spine = (pages: number) => spineEstimate({ cover: 'hardcover', paper: 'standard' }, pages)

test('the spine estimate grows with half the page count', () => {
  expect(spine(40) - spine(20)).toBeCloseTo((20 / 2) * 0.0055 * 72)
  expect(spine(20)).toBeGreaterThan((20 / 2) * 0.0055 * 72)
})

test('a profile can be duplicated, exported and imported, and a broken one is refused', () => {
  const copy = duplicateProfile(profile)
  expect(copy).toMatchObject({ name: `${profile.name} copy`, bleed: profile.bleed })
  expect(copy.id).not.toBe(profile.id)
  expect(readProfile(writeProfile(copy))).toEqual(copy)
  for (const text of ['', 'null', '{}', '{"printerProfile":1,"profile":{"id":"x"}}']) {
    expect(readProfile(text)).toBeNull()
  }
})

test('the included profiles match the plan', () => {
  expect(includedProfiles.map(({ name, bleed }) => [name, bleed.outside, bleed.inside])).toEqual([
    ['Blurb-style photo book', 9, 0],
    ['Generic print shop', 9, 9],
    ['Home printer', 0, 0],
    ['Custom', 9, 0],
  ])
})

test('numbers measured for one size or cover are not used for another', () => {
  const measured = {
    ...profile,
    exportedPage: { width: 585, height: 738 },
    exportedCover: { width: 1188, height: 738 },
    spineWidth: 7,
    enteredFor: { pages: 20, paper: 'standard' as const },
    measuredFor: { size: '8x10' as const, cover: 'softcover' as const },
  }
  const { size, cover } = measured.measuredFor
  const make = (values: object) =>
    makeSpec({ size, cover, paper: 'standard', profile: measured, ...values }).profile
  const none = { exportedCover: null, spineWidth: null, enteredFor: null }
  expect(readProfile(writeProfile(measured))).toEqual(measured)
  expect(make({ paper: 'premium' })).toEqual(measured)
  expect(make({ size: '7x7' })).toMatchObject({ ...none, exportedPage: null })
  const hard = make({ cover: 'hardcover' })
  expect(hard).toMatchObject({ ...none, exportedPage: measured.exportedPage })
  expect(make({ size: '7x7', profile: hard })).toMatchObject({ ...none, exportedPage: null })
})
