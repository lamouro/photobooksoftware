import type {
  Book,
  Box,
  Crop,
  Id,
  Page,
  PageObject,
  Photo,
  PhotoFrame,
  Story,
  TextBox,
  Theme,
} from '@photobook/core'
import { placePhoto } from '@photobook/render'

export type NextId = () => Id

export const plainCrop: Crop = {
  x: 0.5,
  y: 0.5,
  zoom: 1,
  angle: 0,
  quarterTurns: 0,
  flipX: false,
  flipY: false,
  fit: 'cover',
}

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
  look: { filter: 'none', brightness: 0, contrast: 0, warmth: 0, saturation: 0, enhance: 0 },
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

export const isTyped = (story: Story | undefined): boolean =>
  story?.paragraphs.some(({ runs }) =>
    runs.some((run) => 'text' in run && /[\p{L}\p{N}]/u.test(run.text)),
  ) ?? false

const share = (value: number) => Math.min(1, Math.max(0, value))

export function firstCrop({ width, height, analysis }: Photo): Crop {
  const faces = analysis?.faces ?? []
  if (!faces.length) return { ...plainCrop, y: height > width ? 0.42 : 0.5 }
  const left = Math.min(...faces.map(({ x }) => x))
  const top = Math.min(...faces.map(({ y }) => y))
  const right = Math.max(...faces.map((face) => face.x + face.width))
  const bottom = Math.max(...faces.map((face) => face.y + face.height))
  return { ...plainCrop, x: share((left + right) / 2), y: share((top + bottom) / 2) }
}

export function partCrop(photo: Photo, whole: Box, part: Box, crop: Crop): Crop {
  const { x, y, scale } = placePhoto(photo, whole, crop)
  const least = Math.max(part.width / photo.width, part.height / photo.height)
  const across = part.x + part.width / 2 - whole.x - whole.width / 2
  const down = part.y + part.height / 2 - whole.y - whole.height / 2
  return {
    ...crop,
    x: x + across / scale / photo.width,
    y: y + down / scale / photo.height,
    zoom: Math.max(1, scale / least),
  }
}

export function facingPages(book: Book, pageId: Id): [Page, Page] | null {
  const index = book.pages.findIndex(({ id }) => id === pageId)
  const left = index % 2 ? index : index - 1
  const [first, second] = [book.pages[left], book.pages[left + 1]]
  return index > 0 && first && second ? [first, second] : null
}

export const pagesFor = (book: Book, pageId: Id, kind: 'page' | 'spread' | 'cover'): Page[] => {
  if (kind === 'spread') return facingPages(book, pageId) ?? []
  const page = [book.cover, ...book.pages].find(({ id }) => id === pageId)
  return page ? [page] : []
}

export const isPartOf = (pages: Page[], { groupId, photoId }: PhotoFrame): boolean =>
  groupId !== null &&
  pages.filter(({ objects }) =>
    objects.some(
      (object) => isFrame(object) && object.groupId === groupId && object.photoId === photoId,
    ),
  ).length > 1
