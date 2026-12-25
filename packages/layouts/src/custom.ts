import {
  type Book,
  either,
  type FieldName,
  type Guard,
  isFlag,
  isFrameStyle,
  isId,
  isListOf,
  isNumber,
  isOneOf,
  isShape,
  isText as isWords,
  isTheme,
  isWhole,
  newId,
  orNull,
  type Page,
  type PageObject,
  type Theme,
} from '@photobook/core'
import { boxOf, type Layout, type Share, shareOf, type Slot, spacingOf } from './layout.ts'
import { isFrame, isText } from './objects.ts'

export type CustomLayout = Layout & { kind: 'page'; favorite: boolean }

const share = isNumber(-10, 10)
const isBox: Guard<Share> = (value): value is Share =>
  isListOf(share, 4)(value) && value.length === 4
const base = {
  on: isOneOf('page'),
  box: isBox,
  bleed: isFlag,
  angle: isNumber(-360, 360),
  overlaps: isFlag,
}
const isPhotoSlot = isShape({ ...base, kind: isOneOf('photo'), frame: orNull(isFrameStyle) })
const isTextSlot = isShape({
  ...base,
  kind: isOneOf('text'),
  styleId: isId,
  fields: isListOf(
    isOneOf<FieldName>(
      'bookTitle',
      'bookSubtitle',
      'author',
      'chapterName',
      'pageNumber',
      'photoDate',
      'photoCaption',
      'photoFileName',
    ),
    10,
  ),
  captionOf: orNull(isWhole(0, 100)),
  panel: isFlag,
  align: orNull(isOneOf('left', 'center', 'right')),
  verticalAlign: isOneOf('top', 'middle', 'bottom'),
  columns: isWhole(1, 4),
})
export const isCustomLayout: Guard<CustomLayout> = isShape({
  id: isId,
  name: isWords(200),
  kind: isOneOf('page'),
  favorite: isFlag,
  slots: isListOf(either(isPhotoSlot, isTextSlot), 100),
})

export function layoutFromPage(book: Book, page: Page, name: string): CustomLayout {
  const { gap, margin } = spacingOf(book, page.id)
  const { trim } = book.spec
  const safe = {
    x: margin,
    y: margin,
    width: trim.width - 2 * margin,
    height: trim.height - 2 * margin,
  }
  const objects = page.objects.filter(
    (object) => !object.hidden && (isFrame(object) || isText(object)),
  )
  const frames = objects.filter(isFrame)
  const slotFor = (object: PageObject): Slot[] => {
    const common = {
      on: 'page' as const,
      ...shareOf(boxOf(object), safe, trim, { across: gap, down: isFrame(object) ? gap : 0 }),
      angle: object.angle % 360,
      overlaps: true,
    }
    if (isFrame(object)) {
      const { shape, cornerRadius, border, shadow } = object
      return [{ ...common, kind: 'photo', frame: { shape, cornerRadius, border, shadow } }]
    }
    if (!isText(object)) return []
    const paragraph = book.stories[object.storyId]?.paragraphs[0]
    const align = paragraph?.look?.align
    const captionOf = frames.findIndex(({ captionId }) => captionId === object.id)
    return [
      {
        ...common,
        kind: 'text',
        styleId: paragraph?.styleId ?? 'body',
        fields: (paragraph?.runs ?? [])
          .flatMap((run) => ('field' in run ? [run.field] : []))
          .slice(0, 10),
        captionOf: captionOf < 0 ? null : captionOf,
        panel: object.background !== null,
        align: align === 'justify' ? null : (align ?? null),
        verticalAlign: object.verticalAlign,
        columns: Math.min(4, object.columns),
      },
    ]
  }
  return { id: newId(), name, kind: 'page', favorite: false, slots: objects.flatMap(slotFor) }
}

const mostText = 2_000_000

function readFile<T>(text: string, format: string, guard: Guard<T>): T | null {
  if (text.length > mostText) return null
  try {
    const file: unknown = JSON.parse(text)
    const isFile = isShape({ format: isOneOf(format), version: isOneOf(1), content: guard })
    return isFile(file) ? file.content : null
  } catch {
    return null
  }
}

const writeFile = (format: string, content: unknown) =>
  JSON.stringify({ format, version: 1, content }, null, 2)

export const writeLayoutFile = (layout: CustomLayout): string =>
  writeFile('photobook-layout', layout)

export function readLayoutFile(text: string): CustomLayout | null {
  const layout = readFile(text, 'photobook-layout', isCustomLayout)
  const frames = layout?.slots.filter(({ kind }) => kind === 'photo').length ?? 0
  const captionsMatch = layout?.slots.every(
    (slot) => slot.kind === 'photo' || slot.captionOf === null || slot.captionOf < frames,
  )
  return layout && captionsMatch ? { ...layout, id: newId() } : null
}

const isOwnTheme: Guard<Theme> = (value): value is Theme =>
  isTheme(value) && value.background?.kind !== 'photo'

export const writeThemeFile = (theme: Theme): string =>
  writeFile('photobook-theme', {
    ...theme,
    background: theme.background?.kind === 'photo' ? null : theme.background,
  })

export function readThemeFile(text: string): Theme | null {
  const theme = readFile(text, 'photobook-theme', isOwnTheme)
  return theme && { ...theme, id: newId() }
}
