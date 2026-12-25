import {
  type Book,
  type CustomLayout,
  type Guard,
  isCustomLayout,
  isOneOf,
  isShape,
  isTheme,
  type LayoutSlot,
  newId,
  type Page,
  type PageObject,
  type Theme,
} from '@photobook/core'
import { boxOf, shareOf, spacingOf } from './layout.ts'
import { isFrame, isText } from './objects.ts'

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
  const slotFor = (object: PageObject): LayoutSlot[] => {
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
