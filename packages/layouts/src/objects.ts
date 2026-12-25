import {
  type Book,
  type Box,
  type Id,
  type Page,
  type PageObject,
  type PhotoFrame,
  type Story,
  type TextBox,
  type Theme,
  facingPages,
  plainCrop,
  plainLook,
} from '@photobook/core'

export type NextId = () => Id

export const plainStyle: Theme['frame'] = {
  shape: 'rectangle',
  cornerRadius: 0,
  border: null,
  shadow: null,
}

const placed = { angle: 0, groupId: null, locked: false, hidden: false, name: null }

export const plainFrame: Omit<PhotoFrame, 'id' | keyof Box> = {
  ...placed,
  ...plainStyle,
  kind: 'photo',
  photoId: null,
  crop: plainCrop,
  look: plainLook,
  background: null,
  captionId: null,
}

export const plainText: Omit<TextBox, 'id' | 'storyId' | keyof Box> = {
  ...placed,
  kind: 'text',
  verticalAlign: 'top',
  inset: 0,
  background: null,
  columns: 1,
  columnGap: 18,
}

export const isFrame = (object: PageObject): object is PhotoFrame => object.kind === 'photo'
export const isText = (object: PageObject): object is TextBox => object.kind === 'text'

export const wordsIn = (story: Story | undefined): string =>
  (story?.paragraphs ?? [])
    .map(({ runs }) => runs.map((run) => ('text' in run ? run.text : '')).join(''))
    .join('\n')

export const isTyped = (story: Story | undefined): boolean => wordsIn(story).trim() !== ''

export const pagesFor = (book: Book, pageId: Id, kind: 'page' | 'spread' | 'cover'): Page[] => {
  if (kind === 'spread') return facingPages(book, pageId) ?? []
  const page = [book.cover, ...book.pages].find(({ id }) => id === pageId)
  return page ? [page] : []
}

export const isOtherHalf = (object: PageObject, { groupId, photoId }: PhotoFrame): boolean =>
  isFrame(object) && groupId !== null && object.groupId === groupId && object.photoId === photoId

export const isPartOf = (pages: Page[], frame: PhotoFrame): boolean =>
  pages.filter(({ objects }) => objects.some((object) => isOtherHalf(object, frame))).length > 1
