import {
  allPages,
  applyCommands,
  type Background,
  type Book,
  type Color,
  type Command,
  type Id,
  type Layout,
  newId,
  type ObjectValues,
  type Page,
  type PageObject,
  sheetOf,
  type Spacing,
  startingStyles,
  type Story,
  type TextStyle,
  type Theme,
} from '@photobook/core'
import { toRgb } from '@photobook/render'
import { bleeds } from './apply.ts'
import { defaultSpacing, findLayout } from './layout.ts'
import { isFrame, type NextId, plainStyle } from './objects.ts'
import { reflow } from './reflow.ts'

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const keyOf = ({ space, ...channels }: Color) => [space, ...Object.values(channels)].join(' ')

type Recolor = <T>(value: T) => T

function recolorWith(from: Color[], to: Color[]): Recolor {
  const changes = new Map(
    from.flatMap((color, index) => {
      const next = to[index]
      return next ? [[keyOf(color), next] as const] : []
    }),
  )
  const recolor = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(recolor)
    if (typeof value !== 'object' || value === null) return value
    if ('space' in value) return changes.get(keyOf(value as Color)) ?? value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, recolor(item)]))
  }
  return <T>(value: T) => recolor(value) as T
}

function followed<T extends object>(now: T, before: T, next: T, recolor: Recolor): T {
  const changes = (Object.keys(next) as (keyof T)[]).filter((key) => isSame(now[key], before[key]))
  return { ...recolor(now), ...Object.fromEntries(changes.map((key) => [key, next[key]])) }
}

const byId = (styles: TextStyle[]) => new Map(styles.map((style) => [style.id, style]))
const stylesOf = (theme: Theme | null) => theme?.styles ?? startingStyles()

function stylesFor(book: Book, theme: Theme, recolor: Recolor, reset: boolean): TextStyle[] {
  const before = byId(stylesOf(book.theme))
  return stylesOf(theme).flatMap((next) => {
    const now = book.styles[next.id]
    const old = before.get(next.id)
    if (!now || !old || reset) return isSame(now, next) ? [] : [next]
    const style = {
      ...now,
      text: followed(now.text, old.text, next.text, recolor),
      paragraph: followed(now.paragraph, old.paragraph, next.paragraph, recolor),
    }
    return isSame(style, now) ? [] : [style]
  })
}

const paper: Background = { kind: 'color', color: { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 } }

function pinned(book: Book, page: Page, numberStyleId: Id | null): Command[] {
  const stories = page.objects.flatMap((object): Story[] => {
    const story = object.kind === 'text' ? book.stories[object.storyId] : undefined
    if (!story) return []
    const paragraphs = story.paragraphs.map((paragraph) => {
      const style = book.styles[paragraph.styleId]
      if (!style) return paragraph
      return {
        ...paragraph,
        look: { ...style.paragraph, ...paragraph.look },
        runs: paragraph.runs.map((run) => ({ ...run, look: { ...style.text, ...run.look } })),
      }
    })
    return [{ ...story, paragraphs }]
  })
  const background = page.background ?? book.theme?.background ?? paper
  const values = {
    background,
    ...(numberStyleId && !page.numberStyleId ? { numberStyleId } : {}),
  }
  return [
    ...(stories.length ? [{ type: 'putStories' as const, stories }] : []),
    { type: 'changePage' as const, pageId: page.id, values },
  ]
}

function pinnedPages(book: Book, stays: (page: Page) => boolean, nextId: NextId): Command[] {
  const pages = allPages(book).filter((page) => page.kind !== 'cover' && stays(page))
  const { pageNumbers, header } = book
  const style = book.styles[pageNumbers.styleId]
  const hasNumbers = pages.some(({ numberStyleId }) => !numberStyleId)
  const own =
    style && hasNumbers && (pageNumbers.shown || header)
      ? { ...style, id: nextId(), name: `${style.name} (locked pages)` }
      : null
  return [
    ...(own ? [{ type: 'putStyles' as const, styles: [own] }] : []),
    ...pages.flatMap((page) => pinned(book, page, own?.id ?? null)),
  ]
}

function dressed(
  book: Book,
  theme: Theme,
  recolor: Recolor,
  page: Page,
  reset: boolean,
): Command[] {
  const before = book.theme?.frame ?? plainStyle
  const { trim } = sheetOf(book, page)
  const change = (object: PageObject): [Id, ObjectValues][] => {
    let next: PageObject = recolor(object)
    if (isFrame(object) && !bleeds(object, trim)) {
      const { shape, cornerRadius, border, shadow } = object
      const now = { shape, cornerRadius, border, shadow }
      const frame = reset
        ? { ...theme.frame, shape: shape === 'oval' ? shape : theme.frame.shape }
        : followed(now, before, theme.frame, recolor)
      next = { ...recolor(object), ...frame }
    }
    if (isSame(next, object)) return []
    const { id, kind: _kind, ...values } = next
    return [[id, values]]
  }
  const objects = page.objects.flatMap(change)
  const stories = page.objects.flatMap((object): Story[] => {
    const story = object.kind === 'text' ? book.stories[object.storyId] : undefined
    const next = recolor(story)
    return next && !isSame(story, next) ? [next] : []
  })
  const background = reset && page.kind !== 'cover' ? null : recolor(page.background)
  return [
    ...(stories.length ? [{ type: 'putStories' as const, stories }] : []),
    ...(objects.length
      ? [
          {
            type: 'changeObjects' as const,
            pageId: page.id,
            objects: Object.fromEntries(objects),
          },
        ]
      : []),
    ...(isSame(background, page.background)
      ? []
      : [{ type: 'changePage' as const, pageId: page.id, values: { background } }]),
    ...(page.numberStyleId
      ? [{ type: 'changePage' as const, pageId: page.id, values: { numberStyleId: null } }]
      : []),
  ]
}

const isSpacing = (a: Spacing, b: Spacing) =>
  Math.abs(a.gap - b.gap) < 0.01 && Math.abs(a.margin - b.margin) < 0.01

type ThemeOptions = { reset?: boolean; staying?: ReadonlySet<Id>; nextId?: NextId }

export function applyTheme(
  book: Book,
  theme: Theme,
  layouts: Layout[],
  { reset = false, staying, nextId = newId }: ThemeOptions = {},
): Command[] {
  const stays = ({ id, locked }: Page) => locked || Boolean(staying?.has(id))
  const recolor = recolorWith(book.theme?.colors ?? [], theme.colors)
  const styles = stylesFor(book, theme, recolor, reset)
  const commands: Command[] = [
    { type: 'changeBook', values: { theme } },
    ...pinnedPages(book, stays, nextId),
    ...(styles.length ? [{ type: 'putStyles' as const, styles }] : []),
    ...allPages(book)
      .filter((page) => !stays(page))
      .flatMap((page) => dressed(book, theme, recolor, page, reset)),
  ]
  const next = applyCommands(book, commands)
  const [old, spacing] = [defaultSpacing(book), defaultSpacing(next)]
  const done = new Set<Id>()
  for (const page of allPages(next).filter(({ kind }) => kind !== 'cover')) {
    const now = page.spacing ?? old
    const layout = findLayout(layouts, page.layoutId)
    if (stays(page) || done.has(page.id) || !layout || !(reset || isSpacing(now, old))) continue
    const moved = reflow(next, page.id, layout, now, spacing)
    for (const id of moved?.pageIds ?? []) done.add(id)
    commands.push(...(moved?.commands ?? []))
  }
  return commands
}

const nudged = (color: Color, steps: number): Color => {
  const [key, value] = Object.entries(color).at(-1) as [string, number]
  return { ...color, [key]: value + (value < 50 ? steps : -steps) / 100 }
}

function distinct(colors: Color[]): Color[] {
  const seen = new Set<string>()
  return colors.map((color) => {
    let next = color
    for (let steps = 1; seen.has(keyOf(next)); steps++) next = nudged(color, steps)
    seen.add(keyOf(next))
    return next
  })
}

export function recolorTheme(theme: Theme, wanted: Color[]): Theme {
  const colors = distinct(wanted)
  return { ...recolorWith(theme.colors, colors)(theme), colors }
}

export const themeFromBook = (book: Book, name: string): Theme => ({
  colors: [],
  background: null,
  frame: plainStyle,
  gap: 9,
  margin: 36,
  layoutIds: [],
  ...book.theme,
  id: newId(),
  name,
  styles: Object.values(book.styles),
})

function lightness(color: Color): number {
  const [r, g, b] = toRgb(color).map((channel) => {
    const share = channel / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: Color, b: Color): number {
  const [dark, light] = [lightness(a), lightness(b)].toSorted((x, y) => x - y) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

const readable = 4.5

export function hardToRead({ background, styles = [] }: Theme): TextStyle[] {
  const behind =
    background?.kind === 'pattern'
      ? background.colors
      : background?.kind === 'color'
        ? [background.color]
        : [{ space: 'cmyk' as const, c: 0, m: 0, y: 0, k: 0 }]
  return styles.filter(({ text }) => behind.some((color) => contrast(text.color, color) < readable))
}
