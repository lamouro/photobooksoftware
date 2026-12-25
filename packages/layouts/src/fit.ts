import {
  type Book,
  type Command,
  type Id,
  newId,
  type Page,
  type ParagraphLook,
  type Story,
  type TextBox,
} from '@photobook/core'
import { captionFields, pageFields } from '@photobook/render'
import { type Fonts, layoutText } from '@photobook/text'
import { coverGeometry } from './cover.ts'
import { isText, plainText } from './objects.ts'

const smallest = 6
const narrowest = 18

function isTooLong(book: Book, page: Page, box: TextBox, story: Story, fonts: Fonts): boolean {
  const fields = { ...pageFields(book, page), ...captionFields(book, page, box) }
  return layoutText(story, book.styles, box, fonts, fields).overflow !== null
}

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

export function shrinkToFit(book: Book, pageId: Id, fonts: Fonts): Command[] {
  const page = [book.cover, ...book.pages].find(({ id }) => id === pageId)
  if (!page) return []
  const stories = page.objects.filter(isText).flatMap((box): Story[] => {
    const story = book.stories[box.storyId]
    if (!story || box.name || !isTooLong(book, page, box, story, fonts)) return []
    for (let by = 0.96; by > 0.2; by -= 0.04) {
      const smaller = scaled(book, story, by)
      if (!isTooLong(book, page, box, smaller, fonts)) return [smaller]
    }
    return []
  })
  return stories.length ? [{ type: 'putStories', stories }] : []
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

export function spineText(
  book: Book,
  fonts: Fonts,
  { direction = 'down', force = false }: { direction?: 'down' | 'up'; force?: boolean } = {},
): SpineText {
  const { cover } = book
  const { panels, safe } = coverGeometry(book)
  const names = new Set<string>(spineParts.map(({ name }) => name))
  const objectIds = cover.objects.flatMap(({ id, name }) => (name && names.has(name) ? [id] : []))
  const cleared: Command[] = objectIds.length
    ? [{ type: 'deleteObjects', pageId: cover.id, objectIds }]
    : []
  if (panels.spine.width < narrowest && !force) return { commands: cleared, leftOff: 'narrow' }

  const { x, y, width: thickness, height: whole } = safe.spine
  const values = { bookTitle: book.title, bookSubtitle: book.subtitle, author: book.author }
  const make = (size: number) =>
    spineParts
      .filter(({ field }) => values[field].trim())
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
