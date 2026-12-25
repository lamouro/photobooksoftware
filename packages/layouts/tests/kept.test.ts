import { readFile } from 'node:fs/promises'
import {
  applyCommands,
  blankPage,
  type Book,
  type BookSpec,
  type Color,
  type Command,
  type PhotoFrame,
  photosOn,
  type TextBox,
  type Theme,
  undo,
  edit,
  startHistory,
} from '@photobook/core'
import { describePage, layoutBox } from '@photobook/render'
import { Fonts } from '@photobook/text'
import { expect, test } from 'vitest'
import { textBox } from '../../core/tests/sample-book.ts'
import {
  applyLayout,
  applyTheme,
  changeSpec,
  contentsPage,
  draftBook,
  findLayout,
  type Layout,
  layoutFromPage,
  layouts,
  layOut,
  readLayoutFile,
  readThemeFile,
  recolorTheme,
  redoSpread,
  resizeBook,
  shufflePhotos,
  spineLeftOff,
  spineText,
  themes,
  usualChoices,
  withCover,
  writeLayoutFile,
  writeThemeFile,
} from '../src/index.ts'
import { pageId, sampleBook, samplePhoto, shapes } from './samples.ts'

const fonts = new Fonts()
await fonts.load(
  Object.fromEntries(
    [...Object.values(sampleBook().styles), ...themes.flatMap(({ styles = [] }) => styles)].map(
      (style, index) => [String(index), style],
    ),
  ),
  [],
  (file) => readFile(`packages/text/fonts/${file}`),
)

const run = (book: Book, commands: Command[]) => applyCommands(book, commands)
const layoutOf = (id: string) => findLayout(layouts, id) as Layout
const themeOf = (name: string): Theme => themes.find((theme) => theme.name === name)!
const lay = (book: Book, id: string, photoIds: string[], page = pageId(book, 1)) =>
  run(book, applyLayout(book, page, layoutOf(id), { photoIds }).commands)
const framesOn = (book: Book, ...pages: number[]) =>
  pages.flatMap((page) => book.pages[page]!.objects.filter((object) => object.kind === 'photo'))
const changeFrames = (book: Book, change: (frame: PhotoFrame) => Partial<PhotoFrame>) =>
  run(
    book,
    [1, 2].map((page) => ({
      type: 'changeObjects',
      pageId: pageId(book, page),
      objects: Object.fromEntries(framesOn(book, page).map((frame) => [frame.id, change(frame)])),
    })),
  )
const typed = (id: string, text: string, styleId = 'body') => ({
  id,
  paragraphs: [{ styleId, runs: [{ text }] }],
})
const addText = (
  book: Book,
  page: string,
  text: string,
  values: Partial<TextBox> = {},
  styleId = 'body',
) =>
  run(book, [
    {
      type: 'putStories',
      stories: [typed('typed', text, styleId)],
    },
    { type: 'addObjects', pageId: page, objects: [{ ...textBox('typed'), ...values }] },
  ])
const wordsIn = (book: Book) =>
  Object.values(book.stories).map(({ paragraphs }) =>
    paragraphs
      .flatMap(({ runs }) => runs.map((each) => ('text' in each ? each.text : `{${each.field}}`)))
      .join(''),
  )
const typeCaption = (book: Book, text: string) => {
  const box = book.pages[1]!.objects.find((object) => object.kind === 'text')!
  return run(book, [{ type: 'putStories', stories: [typed(box.storyId, text)] }])
}
const resized = (book: Book, spec: Pick<BookSpec, 'size' | 'cover' | 'paper'>) => {
  const result = resizeBook(book, spec, layouts)
  if (!('commands' in result)) throw new Error('The book was not resized')
  return run(book, result.commands)
}
const wide = { size: '10x8', cover: 'softcover', paper: 'standard' } as const
const jacketed = () => sampleBook({ ...shapes.portrait, cover: 'dustjacket' })
const awayAndBack = (book: Book) => {
  const away = run(book, changeSpec(book, { cover: 'hardcover' }))
  return run(away, changeSpec(away, { cover: 'dustjacket' }))
}

test.each(['heading', 'body'])('a contents page keeps typed %s text and adds the list', (style) => {
  const plain = sampleBook()
  const book = addText(plain, pageId(plain, 2), 'For Grandma', {}, style)
  const words = wordsIn(run(book, contentsPage(book, pageId(book, 2), 'Contents')))
  expect(words).toContain('For Grandma')
  expect(words).toContain('Contents')
  expect(words).toContain('{contents}')
})

test('redoing a spread shows a locked photo once', () => {
  const book = lay(sampleBook(), 'two-side-by-side', ['photo-0', 'photo-1'])
  const [first] = framesOn(book, 1)
  const locked = run(book, [
    {
      type: 'changeObjects',
      pageId: pageId(book, 1),
      objects: { [first!.id]: { locked: true } },
    },
  ])
  for (let turn = 0; turn < 6; turn += 1) {
    const next = run(locked, redoSpread(locked, pageId(locked, 1), turn))
    const shown = framesOn(next, 1, 2).map(({ photoId }) => photoId)
    expect(shown.filter((id) => id === 'photo-0')).toHaveLength(1)
    expect(shown).toContain('photo-1')
  }
})

test('redoing a spread keeps the look of every photo', () => {
  const plain = lay(sampleBook(), 'two-side-by-side', ['photo-0', 'photo-1'])
  const book = changeFrames(plain, ({ look }) => ({ look: { ...look, filter: 'mono' } }))
  for (let turn = 0; turn < 6; turn += 1) {
    const next = run(book, redoSpread(book, pageId(book, 1), turn))
    expect(framesOn(next, 1, 2).map(({ look }) => look.filter)).toEqual(['mono', 'mono'])
  }
})

test('a shared layout works in a book without its text style', () => {
  const plain = sampleBook()
  const styled = run(plain, [
    { type: 'putStyles', styles: [{ ...plain.styles.body!, id: 'letters', name: 'Letters' }] },
  ])
  const book = addText(styled, pageId(styled, 1), 'Dear all', {}, 'letters')
  const layout = readLayoutFile(writeLayoutFile(layoutFromPage(book, book.pages[1]!, 'Letter')))!
  const other = sampleBook()
  const next = run(other, layOut(other, pageId(other, 1), layout))
  expect(next.pages[1]!.objects).toHaveLength(1)
})

test('a typed caption stays with its photo when photos are shuffled', () => {
  const start = lay(sampleBook(), 'two-big-small', ['photo-0', 'photo-1'])
  const book = typeCaption(start, 'Grandma at the lake')
  const captioned = (from: Book) => framesOn(from, 1).find(({ captionId }) => captionId)?.photoId
  expect(captioned(book)).toBe('photo-1')
  const next = run(
    book,
    shufflePhotos(book, pageId(book, 1), () => 0.5),
  )
  expect(framesOn(next, 1).map(({ photoId }) => photoId)).toEqual(['photo-1', 'photo-0'])
  expect(captioned(next)).toBe('photo-1')
})

test.each([{ gap: 1e9 }, { margin: 1e9 }, { gap: 900 }, { margin: 900 }])(
  'a theme file with %o never shrinks photos away',
  (spacing) => {
    const book = lay(sampleBook(), 'four-grid', ['photo-0', 'photo-1', 'photo-2', 'photo-3'])
    const theme = readThemeFile(writeThemeFile({ ...themes[0]!, ...spacing }))
    if (!theme) return
    const next = run(book, applyTheme(book, theme, layouts))
    for (const frame of framesOn(next, 1)) expect(frame.width).toBeGreaterThan(50)
  },
)

const crops = (from: Book) => framesOn(from, 1, 2).map(({ crop }) => [crop.zoom, crop.y])

test('a crop made by hand across the fold survives a theme', () => {
  const plain = lay(sampleBook(), 'spread-full', ['photo-0'])
  const book = changeFrames(plain, ({ crop }) => ({ crop: { ...crop, zoom: 2, y: 0.3 } }))
  expect(crops(run(book, applyTheme(book, themes[3]!, layouts)))).toEqual(crops(book))
})

const border = (book: Book) => book.cover.objects.find((object) => object.kind === 'photo')!.border

test('an untouched cover photo follows the new theme', () => {
  const [gallery, snapshots] = [themeOf('Gallery Wall'), themeOf('Snapshots')]
  const make = (theme: Theme) => {
    const plain = sampleBook()
    const looks = applyTheme(plain, theme, layouts).filter(
      ({ type }) => type === 'changeBook' || type === 'putStyles',
    )
    const themed = run(plain, looks)
    return lay(themed, 'cover-framed', ['photo-0'], themed.cover.id)
  }
  const book = make(gallery)
  expect(border(book)).toEqual(gallery.frame.border)
  expect(border(run(book, applyTheme(book, snapshots, layouts)))).toEqual(border(make(snapshots)))
})

test('theme colors that were equal can still be told apart later', () => {
  const night = themes[3]!
  const red: Color = { space: 'cmyk', c: 0, m: 90, y: 80, k: 0 }
  let book = run(sampleBook(), applyTheme(sampleBook(), night, layouts))
  const recolor = (index: number, color: Color) => {
    const colors = book.theme!.colors.with(index, color)
    book = run(book, applyTheme(book, recolorTheme(book.theme!, colors), layouts))
  }
  recolor(1, night.colors[0]!)
  recolor(0, red)
  expect(book.theme!.colors[0]).toEqual(red)
  expect(book.theme!.background).toEqual({ kind: 'color', color: red })
})

test('spine text shrinks with the spine, and says when it no longer fits', () => {
  const plain = sampleBook()
  const long = run(plain, [
    { type: 'addPages', at: 1, pages: Array.from({ length: 280 }, () => blankPage()) },
  ])
  const book = run(long, spineText(long, fonts).commands)
  const cutOff = (from: Book) =>
    from.cover.objects.filter(
      (object) =>
        object.kind === 'text' && layoutBox(from, from.cover, object, fonts).overflow !== null,
    )
  const without = (amount: number) => {
    const pageIds = book.pages.slice(1, 1 + amount).map(({ id }) => id)
    return run(book, withCover(book, [{ type: 'deletePages', pageIds }]))
  }
  const shorter = without(180)
  expect(shorter.cover.objects).toHaveLength(book.cover.objects.length)
  expect(cutOff(shorter)).toEqual([])
  expect(spineLeftOff(book, shorter)).toBeNull()
  const thin = without(280)
  expect(thin.cover.objects.every(({ hidden }) => hidden)).toBe(true)
  expect(spineLeftOff(book, thin)).not.toBeNull()
})

test('hidden flap text stays hidden when the dust jacket comes back', () => {
  const plain = jacketed()
  const flap = { x: 20, y: 100, width: 150, hidden: true }
  const book = addText(plain, plain.cover.id, 'Old draft', flap)
  expect(awayAndBack(book).cover.objects[0]).toMatchObject(flap)
})

test('a wraparound photo reaches over the flaps again', () => {
  const plain = jacketed()
  const book = lay(plain, 'cover-wraparound', ['photo-0'], plain.cover.id)
  const { width } = book.cover.objects[0]!
  expect(awayAndBack(book).cover.objects[0]!.width).toBeCloseTo(width)
})

const numbers = (from: Book, page: number) =>
  describePage(from, from.pages[page]!, fonts).items.flatMap((item) =>
    item.kind === 'text'
      ? item.lines.flatMap(({ runs }) => runs.map(({ color, face }) => [face.family, color]))
      : [],
  )

test('a locked page keeps the look of its page number until it is unlocked', () => {
  const plain = sampleBook()
  const lock = (locked: boolean): Command => ({
    type: 'changePage',
    pageId: pageId(plain, 1),
    values: { locked },
  })
  const book = run(plain, [
    { type: 'changeBook', values: { pageNumbers: { ...plain.pageNumbers, shown: true } } },
    lock(true),
  ])
  const theme = themeOf('Night Drive')
  const next = run(book, applyTheme(book, theme, layouts))
  expect(numbers(next, 1)).toEqual(numbers(book, 1))
  expect(numbers(next, 3)).not.toEqual(numbers(book, 3))
  const unlocked = run(next, [lock(false)])
  const again = run(unlocked, applyTheme(unlocked, theme, layouts))
  expect(numbers(again, 1)).toEqual(numbers(again, 3))
})

test('a new shape keeps typed captions and the look of a photo across the fold', () => {
  const facing = lay(sampleBook(), 'spread-facing', ['photo-0', 'photo-1'])
  const book = typeCaption(facing, 'Grandma at the lake')
  expect(wordsIn(resized(book, wide))).toContain('Grandma at the lake')
  const full = lay(sampleBook(), 'spread-full', ['photo-0'])
  const mono = changeFrames(full, ({ look }) => ({ look: { ...look, filter: 'mono' } }))
  const filters = framesOn(resized(mono, wide), 1, 2).map(({ look }) => look.filter)
  expect(filters).toEqual(['mono', 'mono'])
})

const space = (from: Book) => from.styles.body!.paragraph.spaceAfter

test('spacing and indents set by hand scale with the book', () => {
  const plain = sampleBook(shapes.square)
  const added = addText(plain, pageId(plain, 1), 'Dear all')
  const [story] = Object.values(added.stories)
  const paragraphs = story!.paragraphs.map((paragraph) => ({
    ...paragraph,
    look: { spaceBefore: 20, firstLineIndent: 30 },
  }))
  const book = run(added, [{ type: 'putStories', stories: [{ ...story!, paragraphs }] }])
  const next = resized(book, { size: '12x12', cover: 'hardcover', paper: 'standard' })
  const scale = space(next) / space(book)
  expect(scale).toBeGreaterThan(1.5)
  const { look } = next.stories[story!.id]!.paragraphs[0]!
  expect(look?.firstLineIndent).toBeCloseTo(30 * scale, 1)
  expect(look?.spaceBefore).toBeCloseTo(20 * scale, 1)
})

test('a draft places or lists every photo, and lists the words it replaces', () => {
  const photos = [56, 8, 8, 8].flatMap((size, chapter) =>
    Array.from({ length: size }, (_, index) =>
      samplePhoto(chapter * 100 + index, {
        takenAt: `2024-0${chapter + 1}-01T09:${String(index).padStart(2, '0')}:00`,
        dateFrom: 'photo',
      }),
    ),
  )
  const plain = sampleBook(shapes.portrait, photos)
  const book = addText(plain, pageId(plain, 1), 'Dear all')
  const choices = { ...usualChoices, density: 'full' } as const
  const { commands, placed, leftOut, words } = draftBook(book, { ...choices, into: 'replace' })
  expect(new Set([...placed, ...leftOut.map(({ photoId }) => photoId)]).size).toBe(photos.length)
  const shown = photosOn(run(book, commands))
  expect(placed.filter((id) => !shown.has(id))).toEqual([])
  expect(words).toEqual(['Dear all'])
  expect(draftBook(book, { ...choices, into: 'end' }).words).toEqual([])
})

test('undo takes back a first theme on a book with a locked page', () => {
  const plain = sampleBook()
  const book = run(plain, [
    { type: 'changePage', pageId: pageId(plain, 1), values: { locked: true } },
  ])
  const history = edit(startHistory(book), applyTheme(book, themes[3]!, layouts))
  expect(undo(history).book).toEqual(book)
})
