import {
  type Book,
  type Command,
  type Id,
  newId,
  type Page,
  type PageObject,
  pageSheet,
  type ParagraphLook,
  type Story,
  type TextBox,
  coverGeometry,
  coverSheet,
  resizeBox,
  turnPoint,
} from '@photobook/core'
import { layoutBox } from '@photobook/render'
import type { Fonts } from '@photobook/text'
import { isText, isTyped, plainText } from './objects.ts'

const smallest = 6
const narrowest = 18

const isTooLong = (book: Book, page: Page, box: TextBox, story: Story, fonts: Fonts): boolean =>
  layoutBox({ ...book, stories: { ...book.stories, [story.id]: story } }, page, box, fonts)
    .overflow !== null

const scaled = (book: Book, story: Story, by: number): Story => ({
  ...story,
  paragraphs: story.paragraphs.map((paragraph) => ({
    ...paragraph,
    runs: paragraph.runs.map((run) => {
      const size = run.look?.size ?? book.styles[paragraph.styleId]?.text.size ?? smallest
      return {
        ...run,
        look: { ...run.look, size: Math.max(smallest, Math.floor(size * by * 2) / 2) },
      }
    }),
  })),
})

function shrunk(book: Book, page: Page, box: TextBox, fonts: Fonts): Story[] {
  const story = book.stories[box.storyId]
  if (!story || !isTooLong(book, page, box, story, fonts)) return []
  for (let by = 0.96; by > 0.2; by -= 0.04) {
    const smaller = scaled(book, story, by)
    if (!isTooLong(book, page, box, smaller, fonts)) return [smaller]
  }
  return []
}

export function shrinkToFit(
  book: Book,
  pageId: Id,
  fonts: Fonts,
  isChosen: (box: TextBox) => boolean = ({ name }) => !name,
): Command[] {
  const page = [book.cover, ...book.pages].find(({ id }) => id === pageId)
  if (!page) return []
  const boxes = page.objects.filter(isText).filter(isChosen)
  const stories = boxes.flatMap((box) => shrunk(book, page, box, fonts))
  return stories.length ? [{ type: 'putStories', stories }] : []
}

export function growToFit(book: Book, pageId: Id, boxId: Id, fonts: Fonts): Command[] {
  const page = [book.cover, ...book.pages].find(({ id }) => id === pageId)
  const box = page?.objects.filter(isText).find(({ id }) => id === boxId)
  if (!page || !box) return []
  const { trim, bleed } = page.kind === 'cover' ? coverSheet(book) : pageSheet(book, page)
  const margin = Math.max(0, book.spec.profile.safeMargin)
  const isUpright = box.angle === 0 && page.kind === 'page'
  const top = Math.min(box.y, margin)
  const bottom = Math.max(box.y + box.height, trim.height - margin)
  const most = isUpright ? bottom - top : trim.height + bleed.top + bleed.bottom
  let height = box.height
  let missing = layoutBox(book, page, box, fonts).overflow
  while (missing && height < most) {
    height = Math.min(most, height + missing.height / box.columns + 0.01)
    missing = layoutBox(book, page, { ...box, height }, fonts).overflow
  }
  if (height === box.height) return []
  const grown = resizeBox(
    box,
    { x: 0, y: 1 },
    turnPoint({ x: 0, y: height - box.height }, box.angle),
    { keep: false, fromCenter: false },
  )
  const y = isUpright ? Math.max(top, Math.min(grown.y, bottom - height)) : grown.y
  return [{ type: 'changeObjects', pageId, objects: { [boxId]: { ...grown, y } } }]
}

export type SpineText = { commands: Command[]; leftOff: 'narrow' | 'small' | null }

const spineParts = [
  { name: 'Spine title', field: 'bookTitle', start: 0, length: 0.5, share: 1, align: 'left' },
  {
    name: 'Spine subtitle',
    field: 'bookSubtitle',
    start: 0.5,
    length: 0.24,
    share: 0.7,
    align: 'center',
  },
  { name: 'Spine author', field: 'author', start: 0.74, length: 0.26, share: 0.7, align: 'right' },
] as const

const isSpineText = (object: PageObject): object is TextBox =>
  isText(object) && spineParts.some(({ name }) => name === object.name)

export function fitSpine(before: Book, after: Book): Command[] {
  const narrow = coverGeometry(after).panels.spine.width < narrowest
  return after.cover.objects.filter(isSpineText).flatMap((box): Command[] => {
    const old = before.cover.objects.find(({ id }) => id === box.id)
    const [was, story] = [before.stories[box.storyId], after.stories[box.storyId]]
    if (!old || !was || !story) return []
    const by = Math.min(box.width / old.width, box.height / old.height) + 1e-6
    let isSmall = narrow && by < 1
    const paragraphs = story.paragraphs.map((paragraph, line) => ({
      ...paragraph,
      runs: paragraph.runs.map((run, at) => {
        const wasIn = was.paragraphs[line]
        const [first, now] = [
          wasIn?.runs[at]?.look?.size ?? before.styles[wasIn?.styleId ?? '']?.text.size ?? 0,
          run.look?.size ?? after.styles[paragraph.styleId]?.text.size ?? 0,
        ]
        const size = Math.min(now, Math.floor(first * by * 2) / 2)
        isSmall ||= size < smallest
        return size < now ? { ...run, look: { ...run.look, size: Math.max(smallest, size) } } : run
      }),
    }))
    if (isSmall && !isTyped(story)) {
      return [{ type: 'deleteObjects', pageId: after.cover.id, objectIds: [box.id] }]
    }
    return [{ type: 'putStories', stories: [{ ...story, paragraphs }] }]
  })
}

export function spineLeftOff(before: Book, after: Book): SpineText['leftOff'] {
  const [had, has] = [before, after].map(({ cover }) => cover.objects.some(isSpineText))
  if (!had || has) return null
  return coverGeometry(after).panels.spine.width < narrowest ? 'narrow' : 'small'
}

export function spineText(
  book: Book,
  fonts: Fonts,
  { direction = 'down', force = false }: { direction?: 'down' | 'up'; force?: boolean } = {},
): SpineText {
  const { cover } = book
  const { panels, safe } = coverGeometry(book)
  const spine = cover.objects.filter(isSpineText)
  const written = spine.filter(({ storyId }) => isTyped(book.stories[storyId]))
  const objectIds = spine.filter((box) => !written.includes(box)).map(({ id }) => id)
  const cleared: Command[] = objectIds.length
    ? [{ type: 'deleteObjects', pageId: cover.id, objectIds }]
    : []
  if (panels.spine.width < narrowest && !force) return { commands: cleared, leftOff: 'narrow' }

  const { x, y, width: thickness, height: whole } = safe.spine
  const values = { bookTitle: book.title, bookSubtitle: book.subtitle, author: book.author }
  const make = (size: number) =>
    spineParts
      .filter(
        ({ name, field }) => values[field].trim() && !written.some((box) => box.name === name),
      )
      .map(({ name, field, start, length, share, align }) => {
        const along = whole * length
        const from = direction === 'down' ? start : 1 - start - length
        const storyId = newId()
        const look: Partial<ParagraphLook> = { align, spaceBefore: 0, spaceAfter: 0 }
        const story: Story = {
          id: storyId,
          paragraphs: [
            {
              styleId: 'title',
              look,
              runs: [{ field, look: { size: Math.max(smallest, size * share) } }],
            },
          ],
        }
        const box: TextBox = {
          ...plainText,
          id: newId(),
          storyId,
          name,
          x: x + (thickness - along) / 2,
          y: y + whole * from + (along - thickness) / 2,
          width: along,
          height: thickness,
          angle: direction === 'down' ? 90 : 270,
          verticalAlign: 'middle',
        }
        return { box, story }
      })
  const most = Math.min(book.styles.title?.text.size ?? 36, thickness)
  for (let size = Math.floor(most * 2) / 2; size >= smallest; size -= 0.5) {
    const parts = make(size)
    if (parts.some(({ box, story }) => isTooLong(book, cover, box, story, fonts))) continue
    return {
      commands: [
        ...cleared,
        { type: 'putStories', stories: parts.map(({ story }) => story) },
        { type: 'addObjects', pageId: cover.id, objects: parts.map(({ box }) => box) },
      ],
      leftOff: null,
    }
  }
  return { commands: cleared, leftOff: 'small' }
}
