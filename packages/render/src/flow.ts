import {
  type Book,
  type Id,
  type LinkedBox,
  linkedBoxes,
  type Page,
  type Story,
  type TextBox,
} from '@photobook/core'
import {
  type Fonts,
  flowText,
  type TextFlow,
  type TextLayout,
  type TextPosition,
} from '@photobook/text'
import { captionFields, pageFields, withContents } from './fields.ts'

const parts = [
  'pages',
  'cover',
  'insideCovers',
  'issue',
  'styles',
  'photos',
  'chapters',
  'pageNumbers',
  'title',
  'subtitle',
  'author',
] as const satisfies (keyof Book)[]
type Known = { book: Book; fonts: Fonts; version: number; flow: TextFlow }

const known = new WeakMap<Story, Known>()

export function flowThrough(book: Book, storyId: Id, links: LinkedBox[], fonts: Fonts): TextFlow {
  const story = book.stories[storyId]
  if (!story) throw new Error(`There is no story ${storyId}`)
  return flowText(
    withContents(book, story),
    book.styles,
    links.map(({ box }) => box),
    fonts,
    {
      fields: (at) => {
        const { page, box } = links[at]!
        return { ...pageFields(book, page), ...captionFields(book, page, box) }
      },
      photo: (id) => book.photos[id],
    },
  )
}

export function flowOf(book: Book, storyId: Id, fonts: Fonts): TextFlow {
  const { version } = fonts
  const story = book.stories[storyId]
  const found = story && known.get(story)
  const isSame =
    found?.fonts === fonts &&
    found.version === version &&
    parts.every((part) => found.book[part] === book[part])
  if (isSame) return found.flow
  const flow = flowThrough(book, storyId, linkedBoxes(book, storyId), fonts)
  if (story) known.set(story, { book, fonts, version, flow })
  return flow
}

const shape = ({ width, height, inset, columns, columnGap, verticalAlign }: TextBox) =>
  [width, height, inset, columns, columnGap, verticalAlign].join()

export function layoutBox(book: Book, page: Page, box: TextBox, fonts: Fonts): TextLayout {
  const links = linkedBoxes(book, box.storyId)
  const at = links.findIndex((link) => link.box.id === box.id)
  if (links.length < 2 || at < 0) {
    return flowThrough(book, box.storyId, [{ page, box }], fonts).layout(0)
  }
  const isSame = shape(links[at]!.box) === shape(box)
  const flow = isSame
    ? flowOf(book, box.storyId, fonts)
    : flowThrough(book, box.storyId, links.with(at, { page, box }), fonts)
  return flow.layout(at)
}

export function boxHolding(
  book: Book,
  storyId: Id,
  position: TextPosition,
  fonts: Fonts,
): LinkedBox | null {
  const links = linkedBoxes(book, storyId)
  const [first = null] = links
  return links.length < 2 ? first : (links[flowOf(book, storyId, fonts).boxAt(position)] ?? first)
}
