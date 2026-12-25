import {
  applyCommands,
  blankPages,
  bounds,
  type Book,
  type Border,
  type BookSpec,
  type Box,
  center,
  type Command,
  coverGeometry,
  type Id,
  isBarcode,
  isTrade,
  type Layout,
  makeSpec,
  profileFor,
  type ObjectValues,
  type ParagraphLook,
  type Page,
  pageLimits,
  type PageObject,
  pageSheet,
  panelAt,
  type Sheet,
  type Story,
  type TextStyle,
  union,
} from '@photobook/core'
import { applyLayout, captionsOn } from './apply.ts'
import { changeSpec } from './cover.ts'
import { titlePage } from './draft.ts'
import { fitSpine } from './fit.ts'
import { followMargins } from './flowing.ts'
import { arrange, findLayout, spacingOf } from './layout.ts'
import { isFrame, isText, pagesFor } from './objects.ts'
import { reflow } from './reflow.ts'
import { withTray } from './tray.ts'

type Done = { commands: Command[]; review: Id[] }
export type Resized = Done | { problem: string; tooMany: number }
type Choices = Pick<BookSpec, 'size' | 'cover' | 'paper' | 'inside'>
type Stops = [from: number, to: number][]

const near = 0.5
const smallest = 5
const shapeOf = ({ trim }: BookSpec) => trim.width / trim.height
const smallSide = ({ trim }: BookSpec) => Math.min(trim.width, trim.height)
const halves = (size: number) => Math.max(smallest, Math.round(size * 2) / 2)

export const isSameShape = (a: BookSpec, b: BookSpec): boolean =>
  Math.abs(shapeOf(a) / shapeOf(b) - 1) < 0.03

function along(stops: Stops, at: number): number {
  const [first, last] = [stops[0]!, stops.at(-1)!]
  const share = (last[1] - first[1]) / (last[0] - first[0])
  if (at <= first[0] + near) return first[1] + Math.min(0, at + near - first[0]) * share
  if (at >= last[0] - near) return last[1] + Math.max(0, at - near - last[0]) * share
  const index = stops.findIndex(([from]) => at < from)
  const [a, b] = [stops[index - 1]!, stops[index]!]
  return a[1] + ((at - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
}

function moved(object: PageObject, across: Stops, down: Stops, scale: number): Box {
  const { x, y, width, height, angle } = object
  const middle = { x: along(across, x + width / 2), y: along(down, y + height / 2) }
  const turned = Math.abs(((angle % 180) + 180) % 180)
  if (turned && turned !== 90) {
    const [wide, tall] = [width * scale, height * scale]
    return { x: middle.x - wide / 2, y: middle.y - tall / 2, width: wide, height: tall }
  }
  const by = turned ? (width - height) / 2 : 0
  const [left, right] = [along(across, x + by), along(across, x + width - by)]
  const [top, bottom] = [along(down, y - by), along(down, y + height + by)]
  const [seenWidth, seenHeight] = [Math.max(1, right - left), Math.max(1, bottom - top)]
  const back = turned ? (seenHeight - seenWidth) / 2 : 0
  return {
    x: left - back,
    y: top + back,
    width: turned ? seenHeight : seenWidth,
    height: turned ? seenWidth : seenHeight,
  }
}

const scaledBorder = (border: Border | null, scale: number) =>
  border && { ...border, width: border.width * scale }

function scaledObject(object: PageObject, box: Box, scale: number): ObjectValues {
  if (isText(object)) {
    return { ...box, inset: object.inset * scale, columnGap: object.columnGap * scale }
  }
  if (object.kind === 'line') return { ...box, thickness: object.thickness * scale }
  return { ...box, border: scaledBorder(object.border, scale) }
}

const ends = (
  from: number,
  to: number,
  before: [number, number],
  after: [number, number],
): Stops => [
  [-before[0], -after[0]],
  [0, 0],
  [from, to],
  [from + before[1], to + after[1]],
]

const sheetStops = (from: Sheet, to: Sheet): [Stops, Stops] => [
  ends(
    from.trim.width,
    to.trim.width,
    [from.bleed.left, from.bleed.right],
    [to.bleed.left, to.bleed.right],
  ),
  ends(
    from.trim.height,
    to.trim.height,
    [from.bleed.top, from.bleed.bottom],
    [to.bleed.top, to.bleed.bottom],
  ),
]

function coverStops(book: Book, next: Book): [Stops, Stops] {
  const [from, to] = [coverGeometry(book), coverGeometry(next)]
  const [across, down] = sheetStops(from.sheet, to.sheet)
  const folds = (['spine', 'front'] as const).map((name): [number, number] => [
    from.panels[name].x,
    to.panels[name].x,
  ])
  const flaps: Stops = from.hasFlaps
    ? [
        [from.panels.back.x, to.panels.back.x],
        [from.panels.frontFlap.x, to.panels.frontFlap.x],
      ]
    : []
  return [[...across, ...folds, ...flaps].toSorted(([a], [b]) => a - b), down]
}

const within = (at: number, half: number, from: number, size: number) =>
  Math.min(Math.max(at, from + half), Math.max(from + size - half, from + half))

function placedBarcode(book: Book, next: Book): Command[] {
  const parts = book.cover.objects.filter(isBarcode)
  if (!parts.length) return []
  const [from, to] = [coverGeometry(book), coverGeometry(next)]
  const [across, down] = coverStops(book, next)
  const box = union(parts.map(bounds))
  const [old, usual] = [center(box), center(from.barcode)]
  const isUsual = Math.hypot(old.x - usual.x, old.y - usual.y) < near
  const wanted = isUsual ? center(to.barcode) : { x: along(across, old.x), y: along(down, old.y) }
  const room = to.safe[panelAt(from, old.x)]
  const x = within(wanted.x, box.width / 2, room.x, room.width) - old.x
  const y = within(wanted.y, box.height / 2, room.y, room.height) - old.y
  return [
    {
      type: 'changeObjects',
      pageId: book.cover.id,
      objects: Object.fromEntries(
        parts.map((part) => [
          part.id,
          {
            x: part.x + x,
            y: part.y + y,
            width: part.width,
            height: part.height,
            ...(isText(part) && { inset: part.inset, columnGap: part.columnGap }),
          },
        ]),
      ),
    },
  ]
}

function scaledPage(page: Page, [across, down]: [Stops, Stops], scale: number): Command[] {
  const guides = page.guides?.map((guide) => ({
    ...guide,
    at: along(guide.axis === 'x' ? across : down, guide.at),
  }))
  const spacing = page.spacing && {
    gap: page.spacing.gap * scale,
    margin: page.spacing.margin * scale,
  }
  return [
    ...(page.objects.length
      ? [
          {
            type: 'changeObjects' as const,
            pageId: page.id,
            objects: Object.fromEntries(
              page.objects.map((object) => [
                object.id,
                scaledObject(object, moved(object, across, down, scale), scale),
              ]),
            ),
          },
        ]
      : []),
    ...(guides || spacing
      ? [
          {
            type: 'changePage' as const,
            pageId: page.id,
            values: { ...(guides && { guides }), ...(spacing && { spacing }) },
          },
        ]
      : []),
  ]
}

const scaledStyle = (style: TextStyle, scale: number): TextStyle => ({
  ...style,
  text: { ...style.text, size: halves(style.text.size * scale) },
  paragraph: { ...style.paragraph, ...scaledLook(style.paragraph, scale) },
})

const measured = ['spaceBefore', 'spaceAfter', 'firstLineIndent'] as const

const hasOwnSize = ({ paragraphs }: Story) =>
  paragraphs.some(
    ({ look, runs }) =>
      measured.some((key) => look?.[key]) || runs.some((run) => run.look?.size !== undefined),
  )

const scaledLook = (look: Partial<ParagraphLook>, scale: number): Partial<ParagraphLook> => ({
  ...look,
  ...Object.fromEntries(
    measured.flatMap((key) => {
      const value = look[key]
      return value === undefined ? [] : [[key, value * scale]]
    }),
  ),
})

const scaledStory = (story: Story, scale: number): Story => ({
  ...story,
  paragraphs: story.paragraphs.map((paragraph) => ({
    ...paragraph,
    ...(paragraph.look && { look: scaledLook(paragraph.look, scale) }),
    runs: paragraph.runs.map((run) =>
      run.look?.size === undefined
        ? run
        : { ...run, look: { ...run.look, size: halves(run.look.size * scale) } },
    ),
  })),
})

function layoutLeftAlone(book: Book, page: Page, layouts: Layout[]): Layout | null {
  const layout = findLayout([...layouts, titlePage], page.layoutId)
  if (!layout) return null
  const pages = pagesFor(book, page.id, layout.kind)
  const frames = pages.flatMap(({ objects }) => objects.filter(isFrame))
  const slots = arrange(book, page.id, layout).flatMap(({ slot, parts }) =>
    slot.kind === 'photo' ? parts : [],
  )
  const isPlain =
    frames.length === slots.length &&
    pages.every(
      ({ objects, layoutId }) =>
        layoutId === page.layoutId &&
        objects.every(
          (object) => (isFrame(object) || isText(object)) && !object.locked && !object.hidden,
        ),
    )
  const spacing = spacingOf(book, page.id)
  return isPlain && reflow(book, page.id, layout, spacing, spacing) ? layout : null
}

export function resizeBook(book: Book, choices: Choices, layouts: Layout[]): Resized {
  const { most, reason } = pageLimits(choices)
  if (book.pages.length > most) return { problem: reason, tooMany: book.pages.length - most }
  const { size, cover, paper, inside } = book.spec
  const wanted = { ...(inside && { inside }), ...choices }
  const ink = isTrade(size) && wanted.inside ? { inside: wanted.inside } : {}
  const hasNewInk = (ink.inside ?? 'color') !== (inside ?? 'color')
  if (wanted.cover !== cover || wanted.paper !== paper || hasNewInk) {
    const start = changeSpec(book, { cover: wanted.cover, paper: wanted.paper, ...ink })
    const rest = resizeSheets(applyCommands(book, start), wanted, layouts)
    return { ...rest, commands: [...start, ...rest.commands] }
  }
  return resizeSheets(book, wanted, layouts)
}

function resizeSheets(book: Book, choices: Choices, layouts: Layout[]): Done {
  if (choices.size === book.spec.size) return { commands: [], review: [] }
  const profile = profileFor(book.spec.profile, choices, book.spec)
  const spec = makeSpec({ ...choices, profile })
  const missing = Math.max(0, pageLimits(spec).least - book.pages.length)
  const isSame = isSameShape(book.spec, spec)
  const scale = smallSide(spec) / smallSide(book.spec)
  const styles = Object.values(book.styles).map((style) => scaledStyle(style, scale))
  const onBarcode = new Set(
    book.cover.objects.filter(isBarcode).flatMap((part) => (isText(part) ? [part.storyId] : [])),
  )
  const stories = Object.values(book.stories).filter(
    (story) => hasOwnSize(story) && !onBarcode.has(story.id),
  )
  const { theme, guides } = book
  const flat = sheetStops(
    { trim: book.spec.trim, bleed: { top: 0, right: 0, bottom: 0, left: 0 } },
    { trim: spec.trim, bleed: { top: 0, right: 0, bottom: 0, left: 0 } },
  )
  const start: Command[] = [
    {
      type: 'changeBook',
      values: {
        spec,
        ...(theme && {
          theme: {
            ...theme,
            frame: { ...theme.frame, border: scaledBorder(theme.frame.border, scale) },
            ...(theme.styles && {
              styles: theme.styles.map((style) => scaledStyle(style, scale)),
            }),
          },
        }),
        ...(guides && {
          guides: {
            ...guides,
            all: guides.all.map((guide) => ({
              ...guide,
              at: along(flat[guide.axis === 'x' ? 0 : 1], guide.at),
            })),
          },
        }),
      },
    },
    ...(missing
      ? [
          {
            type: 'addPages' as const,
            at: book.pages.length,
            pages: blankPages(missing),
          },
        ]
      : []),
    { type: 'putStyles', styles },
    ...(stories.length
      ? [
          {
            type: 'putStories' as const,
            stories: stories.map((story) => scaledStory(story, scale)),
          },
        ]
      : []),
  ]
  const next = applyCommands(book, start)
  const commands = [
    ...start,
    ...scaledPage(book.cover, coverStops(book, next), scale),
    ...placedBarcode(book, next),
    ...book.pages.flatMap((page) =>
      scaledPage(page, sheetStops(pageSheet(book, page), pageSheet(next, page)), scale),
    ),
    ...followMargins(book, next),
  ]
  let working = applyCommands(book, commands)
  commands.push(...fitSpine(book, working))
  if (isSame) return { commands, review: [] }
  const done = new Set<Id>()
  const review: Id[] = []
  for (const page of book.pages) {
    if (done.has(page.id) || !page.objects.length) continue
    const layout = page.locked ? null : layoutLeftAlone(book, page, layouts)
    if (!layout) {
      review.push(page.id)
      continue
    }
    const pages = pagesFor(working, page.id, layout.kind)
    const captions = captionsOn(working, pages)
    const pageIds = pages.map(({ id }) => id)
    const applied = withTray(
      working,
      pageIds,
      applyLayout(working, page.id, layout, {
        skipEmpty: true,
        ...(captions && { captions }),
      }),
    )
    for (const id of pageIds) done.add(id)
    commands.push(...applied)
    working = applyCommands(working, applied)
  }
  return { commands, review }
}
