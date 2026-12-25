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
  hasCropMarks,
  includedProfiles,
  isBookPrinter,
  isCoverReady,
  isSpec,
  makeSpec,
  pageCountProblem,
  type Paper,
  papersFor,
  printedCoverSheet,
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

test('cover measurements go out of date with the page count, paper, size or cover', () => {
  const measured = {
    ...profile,
    exportedCover: { width: 1300, height: 760 },
    spineWidth: 20,
    enteredFor: { pages: 20, paper: 'standard' as const },
    measuredFor: { size: '8x10' as const, cover: 'softcover' as const },
  }
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: measured })
  const book = createBook(spec)
  expect(coverMeasurements(book)).toBe('current')
  expect(coverMeasurements(withPages(book, 22))).toBe('outOfDate')
  expect(coverMeasurements({ ...book, spec: { ...spec, paper: 'premium' } })).toBe('outOfDate')
  expect(coverMeasurements({ ...book, spec: { ...spec, cover: 'hardcover' } })).toBe('outOfDate')
  expect(coverMeasurements({ ...book, spec: { ...spec, size: '7x7' } })).toBe('outOfDate')
  expect(coverMeasurements({ ...book, spec: { ...spec, profile } })).toBe('missing')
})

test('a cover whose size is out of date or impossible is not ready to print', () => {
  const measured = {
    ...profile,
    exportedCover: { width: 1300, height: 760 },
    spineWidth: 20,
    enteredFor: { pages: 20, paper: 'standard' as const },
  }
  const bookOf = (change: Partial<typeof profile>) =>
    createBook(
      makeSpec({
        size: '8x10',
        cover: 'softcover',
        paper: 'standard',
        profile: { ...measured, ...change },
      }),
    )
  expect(isCoverReady(bookOf({}))).toBe(true)
  expect(isCoverReady(bookOf({ spineWidth: null }))).toBe(true)
  expect(isCoverReady(bookOf({ exportedCover: null }))).toBe(false)
  expect(isCoverReady(bookOf({ exportedCover: { width: 200, height: 760 } }))).toBe(false)
  for (const book of [bookOf({}), bookOf({ spineWidth: null })]) {
    expect(printedCoverSheet(book)).not.toBeNull()
    expect(isCoverReady(withPages(book, 22))).toBe(false)
    expect(printedCoverSheet(withPages(book, 22))).toBeNull()
  }
})

test('a book printer never gets crop marks, and neither does a copy of its profile', () => {
  const marked = includedProfiles.map((each) => ({ ...each, cropMarks: true }))
  const all = [...marked, ...marked.map(duplicateProfile)]
  expect(all.map(isBookPrinter)).toEqual([true, false, false, false, true, false, false, false])
  expect(all.map(hasCropMarks)).toEqual(all.map((each) => !isBookPrinter(each)))
  expect(readProfile(writeProfile(all[4]!))).toEqual(all[4])
})

test('sizes far beyond any book are refused', () => {
  const spec = makeSpec({ size: '13x11', cover: 'dustjacket', paper: 'premium', profile })
  const huge = { width: 400_000, height: 400_000 }
  const changed = (change: Partial<typeof profile>) => ({
    ...spec,
    profile: { ...profile, ...change },
  })
  const largest = {
    exportedPage: { width: 1000, height: 800 },
    exportedCover: { width: 2700, height: 900 },
    flapWidth: 288,
  }
  expect(isSpec(changed(largest))).toBe(true)
  expect(isSpec({ ...spec, trim: huge })).toBe(false)
  for (const change of [
    { exportedPage: huge },
    { exportedCover: huge },
    { bleed: { ...profile.bleed, outside: 400_000 } },
    { spineWidth: 400_000 },
    { flapWidth: 400_000 },
    { hingeWidth: 400_000 },
    { coverWrap: 400_000 },
  ]) {
    expect(isSpec(changed(change))).toBe(false)
  }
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
