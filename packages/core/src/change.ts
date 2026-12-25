import type { Book, Id, Page, PageObject, Photo, Story, TextStyle } from './book.ts'
import { startingGuides } from './guides.ts'
import { isNotebook } from './limits.ts'
import { isPhoto } from './valid.ts'

const valueKeys = [
  'title',
  'subtitle',
  'author',
  'spec',
  'theme',
  'albums',
  'chapters',
  'notes',
  'pageNumbers',
  'cover',
  'guides',
  'acceptedWarnings',
  'orders',
  'aiTexts',
  'header',
  'layouts',
  'endpapers',
  'issue',
  'notebook',
  'wall',
  'insideCovers',
] as const satisfies (keyof Book)[]

const nothing = {
  guides: startingGuides,
  acceptedWarnings: {},
  orders: [],
  aiTexts: {},
  header: null,
  layouts: [],
  endpapers: null,
} satisfies Partial<Book>

const plainPhoto = { enhance: 0, tags: [] } satisfies Partial<Photo>

export type BookValues = Pick<Book, (typeof valueKeys)[number]>

export type Change = {
  values: Partial<BookValues>
  styles: Record<Id, TextStyle | null>
  stories: Record<Id, Story | null>
  photos: Record<Id, Partial<Photo> | null>
  pages: Record<Id, Page | null>
  pageIds: Id[] | null
}

const byId = (pages: Page[]): Record<Id, Page> =>
  Object.fromEntries(pages.map((page) => [page.id, page]))

const pick = <T extends object>(item: T, keys: (keyof T)[]): Partial<T> =>
  Object.fromEntries(keys.map((key) => [key, item[key]])) as Partial<T>

const changedKeys = <T extends object>(from: T, to: T): (keyof T)[] =>
  (Object.keys({ ...from, ...to }) as (keyof T)[]).filter((key) => from[key] !== to[key])

const own = <T>(items: Record<Id, T>, id: Id): T | undefined =>
  Object.hasOwn(items, id) ? items[id] : undefined

function changedItems<T extends object, C>(
  from: Record<Id, T>,
  to: Record<Id, T>,
  describe: (before: T | undefined, after: T) => C | undefined,
): Record<Id, C | null> {
  if (from === to) return {}
  const changed: Record<Id, C | null> = {}
  for (const [id, item] of Object.entries(to)) {
    const before = own(from, id)
    const change = before === item ? undefined : describe(before, item)
    if (change) changed[id] = change
  }
  for (const id of Object.keys(from)) if (!Object.hasOwn(to, id)) changed[id] = null
  return changed
}

const changedPhoto = (before: Photo, after: Photo): Partial<Photo> =>
  pick(
    after,
    changedKeys({ ...plainPhoto, ...before }, after).filter((key) => after[key] !== undefined),
  )

const whole = <T>(_before: unknown, after: T): T => after

export function difference(from: Book, to: Book): Change {
  const sameOrder =
    from.pages.length === to.pages.length &&
    from.pages.every((page, index) => page.id === to.pages[index]?.id)
  return {
    values: pick(
      { ...nothing, ...to },
      valueKeys.filter((key) => from[key] !== to[key]),
    ),
    styles: changedItems(from.styles, to.styles, whole),
    stories: changedItems(from.stories, to.stories, whole),
    photos: changedItems(from.photos, to.photos, (before, after) =>
      before ? changedPhoto(before, { ...plainPhoto, ...after }) : after,
    ),
    pages: changedItems(byId(from.pages), byId(to.pages), (before, after) =>
      before && changedKeys(before, after).every((key) => key === 'order') ? undefined : after,
    ),
    pageIds: sameOrder ? null : to.pages.map((page) => page.id),
  }
}

export function wholeBook(book: Book): Change {
  return {
    values: pick(
      book,
      valueKeys.filter((key) => book[key] !== undefined),
    ),
    styles: book.styles,
    stories: book.stories,
    photos: book.photos,
    pages: byId(book.pages),
    pageIds: book.pages.map((page) => page.id),
  }
}

function applyItems<T>(items: Record<Id, T>, changes: Record<Id, T | null>): Record<Id, T> {
  const ids = Object.keys(changes)
  if (!ids.length) return items
  const next = { ...items }
  for (const id of ids) {
    const change = changes[id]
    if (change) next[id] = change
    else delete next[id]
  }
  return next
}

export const numbered = (pages: Page[]): Page[] =>
  pages.map((page, order) => (page.order === order ? page : { ...page, order }))

export function applyChange(book: Book, change: Change): Book {
  const photos = Object.entries(change.photos).map(([id, values]) => {
    const photo = values && { ...own(book.photos, id), ...values }
    if (photo && !isPhoto(photo)) throw new Error(`The record of photo ${id} is incomplete`)
    return [id, photo] as const
  })
  const pagesChanged = change.pageIds || Object.keys(change.pages).length
  const known = pagesChanged ? applyItems(byId(book.pages), change.pages) : {}
  const page = (id: Id): Page => {
    const found = own(known, id)
    if (found?.id !== id) throw new Error(`There is no page ${id}`)
    return found
  }
  return {
    ...book,
    ...change.values,
    styles: applyItems(book.styles, change.styles),
    stories: applyItems(book.stories, change.stories),
    photos: applyItems(book.photos, Object.fromEntries(photos)),
    pages: pagesChanged
      ? numbered((change.pageIds ?? book.pages.map(({ id }) => id)).map(page))
      : book.pages,
  }
}

export const insidesOf = ({ insideCovers }: Book): Page[] =>
  insideCovers ? [insideCovers.front, insideCovers.back] : []

export const onInsides = (book: Book, change: (page: Page) => Page): Partial<Book> =>
  book.insideCovers
    ? {
        insideCovers: {
          front: change(book.insideCovers.front),
          back: change(book.insideCovers.back),
        },
      }
    : {}

export function allPages({ cover, pages, insideCovers }: Book): Page[] {
  return insideCovers ? [cover, insideCovers.front, ...pages, insideCovers.back] : [cover, ...pages]
}

export function photosOn(book: Book): Set<Id> {
  const backgrounds = [book.theme?.background, ...allPages(book).map((page) => page.background)]
  const frames = allPages(book).flatMap((page) => page.objects)
  const inText = Object.values(book.stories).flatMap(({ paragraphs }) => paragraphs)
  return new Set([
    ...backgrounds.flatMap((background) =>
      background?.kind === 'photo' ? [background.photoId] : [],
    ),
    ...frames.flatMap((frame) => (frame.kind === 'photo' && frame.photoId ? [frame.photoId] : [])),
    ...inText.flatMap(({ photoId }) => (photoId ? [photoId] : [])),
  ])
}

const missing = (ids: Id[], items: object) => ids.find((id) => !Object.hasOwn(items, id))

export function bookProblem(book: Book): string | null {
  const pages = allPages(book)
  const pageIds = new Set(pages.map((page) => page.id))
  const objectIds = new Set<Id>()
  let objects = 0

  const objectProblem = (page: Page, object: PageObject): string | null => {
    if (object.kind === 'text' && !Object.hasOwn(book.stories, object.storyId)) {
      return `Text box ${object.id} has no story`
    }
    const caption = object.kind === 'photo' && object.captionId
    return caption && !page.objects.some(({ id }) => id === caption)
      ? `Photo frame ${object.id} has no caption ${caption}`
      : null
  }

  const { size } = book.spec
  if (
    Boolean(book.wall) !== (size === 'wall') ||
    Boolean(book.notebook) !== isNotebook(size) ||
    Boolean(book.issue && book.insideCovers) !== (size === 'magazine')
  ) {
    return 'The book does not match its size'
  }
  if (
    book.cover.kind !== 'cover' ||
    book.pages.some(({ kind }) => kind !== 'page') ||
    insidesOf(book).some(({ kind }) => kind !== 'inside')
  ) {
    return 'The cover and the inside pages are mixed up'
  }
  if (book.pages.some((page, index) => page.order !== index)) return 'The pages are out of order'
  for (const page of pages) {
    for (const object of page.objects) {
      objects += 1
      objectIds.add(object.id)
      const problem = objectProblem(page, object)
      if (problem) return problem
    }
  }
  if (pageIds.size !== pages.length) return 'Two pages have the same ID'
  if (objectIds.size !== objects) return 'Two objects have the same ID'
  for (const items of [book.styles, book.stories, book.photos]) {
    for (const [key, { id }] of Object.entries(items)) {
      if (key !== id) return `${id} is stored as ${key}`
    }
  }
  for (const list of [book.albums, book.chapters, book.notes]) {
    if (new Set(list.map(({ id }) => id)).size !== list.length) return 'Two items have the same ID'
  }

  const photo = missing(
    [...photosOn(book), ...book.albums.flatMap((album) => album.photoIds)],
    book.photos,
  )
  if (photo) return `There is no photo ${photo}`
  const styles = Object.values(book.stories).flatMap((story) =>
    story.paragraphs.map((paragraph) => paragraph.styleId),
  )
  const style = missing(
    [book.pageNumbers.styleId, ...pages.flatMap((page) => page.numberStyleId ?? []), ...styles],
    book.styles,
  )
  if (style) return `There is no text style ${style}`
  const page = [
    ...book.chapters.map((chapter) => chapter.startPageId),
    ...book.notes.map((note) => note.pageId),
  ].find((id) => !pageIds.has(id))
  return page ? `There is no page ${page}` : null
}
