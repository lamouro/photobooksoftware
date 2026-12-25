import { applyCommands, type Book, type Color, type Command, type Theme } from '@photobook/core'
import { bundledFaces } from '@photobook/text'
import { expect, test } from 'vitest'
import {
  applyLayout,
  applyTheme,
  contrast,
  defaultSpacing,
  findLayout,
  hardToRead,
  type Layout,
  layouts,
  readThemeFile,
  recolorTheme,
  themeFromBook,
  themes,
  writeThemeFile,
} from '../src/index.ts'
import { pageId, sampleBook } from './samples.ts'

const themeOf = (id: string): Theme => {
  const theme = themes.find((item) => item.id === id)
  if (!theme) throw new Error(`There is no ${id}`)
  return theme
}
const layoutOf = (id: string) => findLayout(layouts, id) as Layout
const run = (book: Book, ...commands: Command[]) => applyCommands(book, commands)
const dress = (book: Book, id: string, reset = false) =>
  run(book, ...applyTheme(book, themeOf(id), layouts, { reset }))
const frames = (book: Book, index: number) =>
  (book.pages[index]?.objects ?? []).filter((object) => object.kind === 'photo')

function colorsIn(value: unknown): Color[] {
  if (typeof value !== 'object' || value === null) return []
  return 'space' in value ? [value as Color] : Object.values(value).flatMap(colorsIn)
}

const started = () => {
  const book = sampleBook()
  const grid = applyLayout(book, pageId(book, 1), layoutOf('four-grid'), {
    photoIds: ['photo-0', 'photo-1', 'photo-2', 'photo-3'],
  })
  const next = run(book, ...grid.commands)
  const full = applyLayout(next, pageId(book, 2), layoutOf('one-full'), { photoIds: ['photo-4'] })
  const letter = applyLayout(next, pageId(book, 3), layoutOf('letter'))
  return run(next, ...full.commands, ...letter.commands)
}

test('there are 12 complete themes whose layouts and fonts exist', () => {
  expect(themes).toHaveLength(12)
  const families = new Set(bundledFaces.map(({ family }) => family))
  for (const { name, styles = [], layoutIds, colors } of themes) {
    expect(styles, name).toHaveLength(8)
    expect(new Set(colors.map((color) => JSON.stringify(color))).size, name).toBe(5)
    expect(
      layoutIds.filter((id) => !findLayout(layouts, id)),
      name,
    ).toEqual([])
    expect(
      styles.filter(({ text }) => !families.has(text.family)),
      name,
    ).toEqual([])
  }
  expect(new Set(themes.map((theme) => JSON.stringify([theme.styles, theme.colors]))).size).toBe(12)
})

test('every style is readable on its paper and tint', () => {
  for (const theme of themes) {
    expect(hardToRead(theme), theme.name).toEqual([])
    const [paper, , , , tint] = theme.colors
    for (const { name, text } of theme.styles ?? []) {
      for (const behind of [paper, tint]) {
        if (behind)
          expect(contrast(text.color, behind), `${theme.name} ${name}`).toBeGreaterThan(4.5)
      }
    }
  }
})

test('every color is a CMYK mix that a press can hold', () => {
  for (const theme of themes) {
    for (const color of colorsIn(theme)) {
      if (color.space !== 'cmyk') throw new Error(`${theme.name} has a color outside CMYK`)
      const { c, m, y, k } = color
      expect(Math.max(c, m, y, k), theme.name).toBeLessThanOrEqual(100)
      expect(c + m + y + k, theme.name).toBeLessThanOrEqual(260)
    }
  }
})

test('contrast follows the known extremes', () => {
  const [white, black] = [0, 100].map((k): Color => ({ space: 'cmyk', c: 0, m: 0, y: 0, k }))
  if (!white || !black) throw new Error('No colors')
  expect(contrast(white, black)).toBeCloseTo(21)
  expect(contrast(white, white)).toBe(1)
})

const plain = (from: Book) =>
  JSON.parse(JSON.stringify(from.pages), (_key, value) =>
    typeof value === 'number' ? Number(value.toFixed(6)) : value,
  ) as unknown

test('switching through every theme ends in the same book as going there at once', () => {
  const book = started()
  const travelled = themes.reduce((now, { id }) => dress(now, id), book)
  const direct = dress(book, 'monograph')
  expect(travelled.styles).toEqual(direct.styles)
  expect(travelled.cover).toEqual(direct.cover)
  expect(plain(travelled)).toEqual(plain(direct))
})

test('a theme changes gap, border and corners but not photos, words or full pages', () => {
  const book = started()
  const next = dress(book, 'snapshots')
  expect(frames(next, 1).map(({ photoId }) => photoId)).toEqual(
    frames(book, 1).map(({ photoId }) => photoId),
  )
  expect(frames(next, 1).every(({ border }) => border?.width === 5)).toBe(true)
  expect(frames(next, 2)[0]).toEqual(frames(book, 2)[0])
  expect(next.pages[1]?.spacing).toEqual(defaultSpacing(next))
  expect(next.stories).toEqual(book.stories)
})

test('hand-made changes are kept until they are reset', () => {
  let book = dress(started(), 'plain-paper')
  const [first] = frames(book, 1)
  const body = book.styles.body
  if (!first || !body) throw new Error('No frame')
  const red: Color = { space: 'rgb', r: 200, g: 20, b: 20 }
  const border = { width: 9, color: red, position: 'inside' } as const
  book = run(
    book,
    { type: 'changeObjects', pageId: pageId(book, 1), objects: { [first.id]: { border } } },
    { type: 'putStyles', styles: [{ ...body, text: { ...body.text, size: 17 } }] },
    {
      type: 'changePage',
      pageId: pageId(book, 5),
      values: { background: { kind: 'color', color: red } },
    },
  )
  const kept = dress(book, 'orchard')
  expect(frames(kept, 1)[0]).toMatchObject({ border, shape: 'rounded' })
  expect(kept.styles.body?.text).toMatchObject({ size: 17, family: 'Alice' })
  expect(kept.pages[5]?.background).toEqual({ kind: 'color', color: red })
  const reset = dress(kept, 'orchard', true)
  expect(frames(reset, 1)[0]?.border).toBeNull()
  expect(reset.styles.body?.text.size).toBe(11)
  expect(reset.pages[5]?.background).toBeNull()
})

test('a locked page looks the same after a theme change', () => {
  let book = dress(started(), 'field-notes')
  book = run(book, { type: 'changePage', pageId: pageId(book, 1), values: { locked: true } })
  const next = dress(book, 'night-drive')
  expect(next.pages[1]?.objects).toEqual(book.pages[1]?.objects)
  expect(next.pages[1]?.background).toEqual(book.theme?.background)
})

test('a new color set reaches styles, backgrounds and objects', () => {
  const book = dress(started(), 'gallery-wall')
  const theme = book.theme
  if (!theme) throw new Error('No theme')
  const colors = theme.colors.map((_, index): Color => ({
    space: 'cmyk',
    c: index,
    m: 7,
    y: 9,
    k: index === 0 ? 0 : 80,
  }))
  const next = run(book, ...applyTheme(book, recolorTheme(theme, colors), layouts))
  expect(next.theme?.background).toEqual({ kind: 'color', color: colors[0] })
  expect(next.styles.body?.text.color).toEqual(colors[1])
  expect(next.styles.caption?.text.color).toEqual(colors[2])
  expect(next.theme?.colors).toEqual(colors)
})

test('the current look can be saved, exported and read back, and other files are refused', () => {
  const book = dress(started(), 'vows')
  const mine = themeFromBook(book, 'Mine')
  const read = readThemeFile(writeThemeFile(mine))
  expect({ ...read, id: mine.id }).toEqual(mine)
  const again = run(sampleBook(), ...applyTheme(sampleBook(), mine, layouts))
  expect(again.styles).toEqual(book.styles)
  for (const text of [
    '',
    '[]',
    JSON.stringify(mine),
    writeThemeFile({ ...mine, gap: -1 }),
    writeThemeFile({ ...mine, extra: true } as Theme),
    writeThemeFile(mine).replace('photobook-theme', 'photobook-layout'),
  ]) {
    expect(readThemeFile(text)).toBeNull()
  }
})
