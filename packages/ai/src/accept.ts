import { type Book, type Command, type Id, newId, type Story } from '@photobook/core'
import { changeParagraph, paragraphText, type TextChange } from './changes.ts'

type Place = { paragraph: number; offset: number }
export type TextSelection = { storyId: Id; from: Place; to: Place }

const rememberTexts = (book: Book, texts: Iterable<readonly [Id, string]>): Command => ({
  type: 'changeBook',
  values: { aiTexts: { ...book.aiTexts, ...Object.fromEntries(texts) } },
})

export function acceptCaptions(
  book: Book,
  captions: ReadonlyMap<Id, string>,
  typed: ReadonlySet<Id> = new Set(),
): Command[] {
  const photos = [...captions].flatMap(([id, caption]) => {
    const photo = book.photos[id]
    return photo ? [{ ...photo, caption }] : []
  })
  const boxes = new Set(
    [book.cover, ...book.pages]
      .flatMap(({ objects }) => objects)
      .flatMap((object) =>
        object.kind === 'photo' && object.photoId && captions.has(object.photoId)
          ? [object.captionId]
          : [],
      ),
  )
  const empty = [book.cover, ...book.pages]
    .flatMap(({ objects }) => objects)
    .flatMap((object) => {
      const story = object.kind === 'text' && boxes.has(object.id) && book.stories[object.storyId]
      return story && !story.paragraphs.some((each) => paragraphText(each)) ? [story] : []
    })
  const stories = empty.map(({ id, paragraphs }): Story => {
    const [first] = paragraphs
    return {
      id,
      paragraphs: [{ styleId: 'caption', ...first, runs: [{ field: 'photoCaption' }] }],
    }
  })
  return [
    ...(photos.length ? [{ type: 'putPhotos', photos } as const] : []),
    ...(stories.length ? [{ type: 'putStories', stories } as const] : []),
    rememberTexts(
      book,
      photos.filter(({ id }) => !typed.has(id)).map(({ id, caption }) => [id, caption] as const),
    ),
  ]
}

export const acceptChapters = (book: Book, names: ReadonlyMap<Id, string>): Command[] => [
  {
    type: 'changeBook',
    values: {
      chapters: book.chapters.map((chapter) => ({
        ...chapter,
        name: names.get(chapter.id) ?? chapter.name,
      })),
    },
  },
]

export const acceptTitle = (values: { title: string; subtitle: string }): Command[] => [
  { type: 'changeBook', values },
]

export function placeIntro(book: Book, pageId: Id, text: string): Command[] {
  const { spec, styles } = book
  const { trim, profile } = spec
  const { safeMargin } = profile
  const styleId = styles.body ? 'body' : Object.keys(styles)[0]
  if (!styleId) throw new Error('This book has no text styles')
  const story: Story = { id: newId(), paragraphs: [{ styleId, runs: [{ text }] }] }
  return [
    { type: 'putStories', stories: [story] },
    {
      type: 'addObjects',
      pageId,
      objects: [
        {
          id: newId(),
          kind: 'text',
          storyId: story.id,
          x: safeMargin,
          y: safeMargin,
          width: trim.width - 2 * safeMargin,
          height: (trim.height - 2 * safeMargin) / 2,
          angle: 0,
          groupId: null,
          locked: false,
          hidden: false,
          name: null,
          verticalAlign: 'top',
          inset: 0,
          background: null,
          columns: 1,
          columnGap: 12,
        },
      ],
    },
    rememberTexts(book, [[story.id, text]]),
  ]
}

const endsOf = ({ from, to }: TextSelection, paragraph: number, length: number) => ({
  start: paragraph === from.paragraph ? from.offset : 0,
  end: paragraph === to.paragraph ? to.offset : length,
})

export const selectedText = (story: Story, selection: TextSelection): string[] =>
  story.paragraphs
    .slice(selection.from.paragraph, selection.to.paragraph + 1)
    .map(paragraphText)
    .map((text, index) => {
      const { start, end } = endsOf(selection, selection.from.paragraph + index, text.length)
      return text.slice(start, end)
    })

export function changeSelection(
  story: Story,
  selection: TextSelection,
  changes: TextChange[][],
): Story {
  const first = selection.from.paragraph
  return {
    ...story,
    paragraphs: story.paragraphs.map((paragraph, index) => {
      const own = changes[index - first]
      if (!own?.length) return paragraph
      const { start } = endsOf(selection, index, 0)
      return changeParagraph(
        paragraph,
        own.map(({ from, to, text }) => ({ from: from + start, to: to + start, text })),
      )
    }),
  }
}
