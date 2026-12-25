import {
  applyCommands,
  bookSizes,
  coverGeometry,
  drawBarcode,
  fitChoices,
  isBarcode,
  makeSpec,
  pageLimits,
  photosOn,
  readIsbn,
  sheetOf,
  type Book,
  type Isbn,
  type SizeId,
} from '@photobook/core'
import { expect, test } from 'vitest'
import { draftBook, isSameShape, layouts, resizeBook, themes, usualChoices } from '../src/index.ts'
import { profile, sampleBook, samplePhoto } from './samples.ts'

const photos = Array.from({ length: 40 }, (_, index) =>
  samplePhoto(index, {
    takenAt: `2024-06-${String(10 + Math.floor(index / 14) * 5).padStart(2, '0')}T09:${String(index).padStart(2, '0')}:00`,
    caption: `Photo ${index}`,
  }),
)

function drafted(size: SizeId): Book {
  const spec = makeSpec({
    ...fitChoices({ size, cover: 'softcover', paper: 'standard' }),
    profile,
  })
  const book = sampleBook(spec, photos)
  const { commands } = draftBook(book, {
    ...usualChoices,
    into: 'replace',
    theme: themes[4]!,
    captions: 'caption',
  })
  return applyCommands(book, commands)
}

const words = (book: Book) =>
  [book.cover, ...book.pages]
    .flatMap(({ objects }) => objects)
    .flatMap((object) => (object.kind === 'text' ? [object.storyId] : []))
    .flatMap((id) => book.stories[id]?.paragraphs ?? [])
    .flatMap(({ runs }) => runs.map((run) => ('text' in run ? run.text : `{${run.field}}`)))
    .filter(Boolean)
    .toSorted()

const isCaption = (word: string) => word === '{photoCaption}'

const pairs = bookSizes.flatMap(({ id: from }) =>
  bookSizes.flatMap(({ id: to }) => (from === to ? [] : [[from, to] as const])),
)

test.each(pairs)('%s to %s keeps every photo and all words', (from, to) => {
  const book = drafted(from)
  const choices = fitChoices({ size: to, cover: book.spec.cover, paper: book.spec.paper })
  const result = resizeBook(book, choices, layouts)
  if ('problem' in result) throw new Error(result.problem)
  const next = applyCommands(book, result.commands)
  expect(next.spec.size).toBe(to)
  expect(next.spec.trim).toEqual(bookSizes.find(({ id }) => id === to)?.trim)
  expect(photosOn(next)).toEqual(photosOn(book))
  const [before, after] = [words(book), words(next)]
  expect(after.filter((word) => !isCaption(word))).toEqual(
    before.filter((word) => !isCaption(word)),
  )
  expect(after.filter(isCaption).length).toBeGreaterThanOrEqual(before.filter(isCaption).length)
  expect(result.review).toEqual([])
  for (const page of [next.cover, ...next.pages]) {
    const { trim, bleed } = sheetOf(next, page)
    for (const { x, y, width, height } of page.objects) {
      expect(x).toBeGreaterThanOrEqual(-bleed.left - 0.01)
      expect(y).toBeGreaterThanOrEqual(-bleed.top - 0.01)
      expect(x + width).toBeLessThanOrEqual(trim.width + bleed.right + 0.01)
      expect(y + height).toBeLessThanOrEqual(trim.height + bleed.bottom + 0.01)
    }
  }
})

test('the same shape scales frames and rounds text to half points', () => {
  const book = drafted('7x7')
  const result = resizeBook(book, { size: '12x12', cover: 'hardcover', paper: 'standard' }, layouts)
  if ('problem' in result) throw new Error(result.problem)
  const next = applyCommands(book, result.commands)
  expect(isSameShape(book.spec, next.spec)).toBe(true)
  expect(next.pages.map(({ layoutId }) => layoutId)).toEqual(
    book.pages.map(({ layoutId }) => layoutId),
  )
  for (const { text } of Object.values(next.styles)) expect((text.size * 2) % 1).toBe(0)
  expect(next.styles.body!.text.size).toBeGreaterThan(book.styles.body!.text.size * 1.6)
  const bleeding = book.pages.flatMap(({ objects }, index) =>
    objects.flatMap((object, at) => (object.y < -8 ? [next.pages[index]?.objects[at]?.y] : [])),
  )
  expect(bleeding.length).toBeGreaterThan(0)
  for (const top of bleeding) expect(top).toBe(-9)
})

test('pages changed by hand are scaled and listed', () => {
  const book = drafted('8x10')
  const page = book.pages.find(({ objects }) => objects.some(({ kind }) => kind === 'photo'))!
  const frame = page.objects.find(({ kind }) => kind === 'photo')!
  const changed = applyCommands(book, [
    {
      type: 'changeObjects',
      pageId: page.id,
      objects: { [frame.id]: { x: 100, y: 100, width: 100, height: 90 } },
    },
  ])
  const result = resizeBook(
    changed,
    { size: '10x8', cover: 'softcover', paper: 'standard' },
    layouts,
  )
  if ('problem' in result) throw new Error(result.problem)
  expect(result.review).toEqual([page.id])
  const next = applyCommands(changed, result.commands)
  const moved = next.pages[page.order]?.objects.find(({ id }) => id === frame.id)
  expect(moved?.x).toBeCloseTo((100 * 684) / 576)
  expect(moved?.height).toBeCloseTo((90 * 576) / 720)
})

test('a book over the new limit is refused with the pages to remove', () => {
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile })
  const { most } = pageLimits({ size: '5x5', cover: 'softcover', paper: 'standard' })
  const start = sampleBook(spec, photos)
  const pages = Array.from({ length: most + 6 }, (_, order) => ({
    ...start.pages[0]!,
    id: `page-${order}`,
    order,
  }))
  const result = resizeBook(
    { ...start, pages },
    { size: '5x5', cover: 'softcover', paper: 'standard' },
    layouts,
  )
  expect(result).toEqual({ problem: 'A 5 × 5 in book holds up to 80 pages', tooMany: 6 })
})

test('changing only the cover keeps the pages as they are', () => {
  const book = drafted('8x10')
  const result = resizeBook(book, { size: '8x10', cover: 'dustjacket', paper: 'premium' }, layouts)
  if ('problem' in result) throw new Error(result.problem)
  const next = applyCommands(book, result.commands)
  expect(next.pages).toEqual(book.pages)
  expect(coverGeometry(next).hasFlaps).toBe(true)
})

const parts = (of: Book) => of.cover.objects.filter(isBarcode)
test.each(pairs)('from %s to %s the barcode keeps its size and stays on the back', (from, to) => {
  const spec = makeSpec({
    ...fitChoices({ size: from, cover: 'softcover', paper: 'standard' }),
    profile,
  })
  const start = sampleBook(spec, photos)
  const book = applyCommands(start, drawBarcode(start, readIsbn('978-3-16-148410-0') as Isbn))
  const { cover, paper } = book.spec
  const result = resizeBook(book, fitChoices({ size: to, cover, paper }), layouts)
  if ('problem' in result) throw new Error(result.problem)
  const next = applyCommands(book, result.commands)
  const [label, ...rest] = parts(book)
  const [moved] = parts(next)
  expect(parts(next)).toHaveLength(rest.length + 1)
  for (const [index, part] of parts(next).entries()) {
    const old = parts(book)[index]!
    expect(part.width).toBeCloseTo(old.width, 6)
    expect(part.height).toBeCloseTo(old.height, 6)
    expect(part.x - moved!.x).toBeCloseTo(old.x - label!.x, 6)
    expect(part.y - moved!.y).toBeCloseTo(old.y - label!.y, 6)
    if (part.kind === 'text') expect(next.stories[part.storyId]).toEqual(book.stories[part.storyId])
  }
  const { back } = coverGeometry(next).safe
  expect(moved!.x).toBeGreaterThanOrEqual(back.x - 0.01)
  expect(moved!.x + moved!.width).toBeLessThanOrEqual(back.x + back.width + 0.01)
  expect(moved!.y).toBeGreaterThanOrEqual(back.y - 0.01)
  expect(moved!.y + moved!.height).toBeLessThanOrEqual(back.y + back.height + 0.01)
})
