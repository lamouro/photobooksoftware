import type { Book, BookSpec, Id, Page, PageObject, Photo, Story, TextStyle } from './book.ts'
import {
  allPages,
  bookProblem,
  type BookValues,
  difference,
  insidesOf,
  numbered,
  onInsides,
} from './change.ts'
import { pagesProblem } from './limits.ts'
import { isChange } from './valid.ts'

type WithoutIdentity<T> = T extends PageObject ? Partial<Omit<T, 'id' | 'kind'>> : never
export type ObjectValues = WithoutIdentity<PageObject>

export type Command =
  | { type: 'changeBook'; values: Partial<Omit<BookValues, 'cover' | 'insideCovers'>> }
  | { type: 'addPages'; at: number; pages: Page[] }
  | { type: 'deletePages'; pageIds: Id[] }
  | { type: 'movePages'; pageIds: Id[]; to: number }
  | { type: 'swapPages'; pageIds: [Id, Id] }
  | {
      type: 'changePage'
      pageId: Id
      values: Partial<
        Pick<
          Page,
          | 'layoutId'
          | 'background'
          | 'locked'
          | 'numberHidden'
          | 'guides'
          | 'spacing'
          | 'tray'
          | 'numberStyleId'
          | 'flaps'
        >
      >
    }
  | { type: 'addObjects'; pageId: Id; objects: PageObject[]; at?: number }
  | { type: 'changeObjects'; pageId: Id; objects: Record<Id, ObjectValues> }
  | { type: 'deleteObjects'; pageId: Id; objectIds: Id[] }
  | { type: 'reorderObjects'; pageId: Id; objectIds: Id[]; to: number }
  | { type: 'groupObjects'; pageId: Id; objectIds: Id[]; groupId: Id | null }
  | { type: 'putStories'; stories: Story[] }
  | { type: 'putStyles'; styles: TextStyle[] }
  | { type: 'deleteStyle'; styleId: Id; replaceWith: Id }
  | { type: 'putPhotos'; photos: Photo[] }
  | { type: 'deletePhotos'; photoIds: Id[] }

const names: Record<Exclude<Command['type'], 'changeBook'>, string> = {
  addPages: 'Add pages',
  deletePages: 'Delete pages',
  movePages: 'Move pages',
  swapPages: 'Swap pages',
  changePage: 'Change page',
  addObjects: 'Add to page',
  changeObjects: 'Change on page',
  deleteObjects: 'Delete from page',
  reorderObjects: 'Change order',
  groupObjects: 'Group',
  putStories: 'Edit text',
  putStyles: 'Change text style',
  deleteStyle: 'Delete text style',
  putPhotos: 'Change photos',
  deletePhotos: 'Remove photos',
}

const valueNames: Record<Exclude<keyof BookValues, 'cover' | 'insideCovers'>, string> = {
  title: 'Change title',
  subtitle: 'Change subtitle',
  author: 'Change author',
  spec: 'Change size or paper',
  theme: 'Change theme',
  albums: 'Change albums',
  chapters: 'Change chapters',
  notes: 'Change notes',
  pageNumbers: 'Change page numbers',
  guides: 'Change guides',
  acceptedWarnings: 'Accept a warning',
  orders: 'Note an order',
  aiTexts: 'Accept AI text',
  header: 'Change header',
  layouts: 'Change layouts',
  endpapers: 'Change endpapers',
  issue: 'Change issue',
  notebook: 'Change notebook pages',
  wall: 'Change edges',
}

export function commandName(command: Command | undefined): string {
  if (command?.type === 'groupObjects' && !command.groupId) return 'Ungroup'
  if (command && command.type !== 'changeBook') return names[command.type]
  const [key] = Object.keys(command?.values ?? {}) as (keyof typeof valueNames)[]
  return key ? valueNames[key] : 'Change book'
}

const idsOf = (items: { id: Id }[]) => new Set(items.map(({ id }) => id))

function chosen<T extends { id: Id }>(items: T[], ids: Id[]): (item: T) => boolean {
  const known = idsOf(items)
  const unknown = ids.find((id) => !known.has(id))
  if (unknown) throw new Error(`There is no ${unknown} here`)
  const wanted = new Set(ids)
  return (item) => wanted.has(item.id)
}

function without<T extends { id: Id }>(items: T[], ids: Id[]): T[] {
  const isChosen = chosen(items, ids)
  return items.filter((item) => !isChosen(item))
}

const moved = <T extends { id: Id }>(items: T[], ids: Id[], to: number): T[] =>
  without(items, ids).toSpliced(to, 0, ...items.filter(chosen(items, ids)))

function onPage(book: Book, pageId: Id, change: (page: Page) => Page): Book {
  if (book.cover.id === pageId) return { ...book, cover: change(book.cover) }
  if (insidesOf(book).some(({ id }) => id === pageId)) {
    return { ...book, ...onInsides(book, (page) => (page.id === pageId ? change(page) : page)) }
  }
  const isChosen = chosen(book.pages, [pageId])
  return { ...book, pages: book.pages.map((page) => (isChosen(page) ? change(page) : page)) }
}

const onObjects = (book: Book, pageId: Id, change: (objects: PageObject[]) => PageObject[]): Book =>
  onPage(book, pageId, (page) => ({ ...page, objects: change(page.objects) }))

const changeObjects = (
  objects: PageObject[],
  ids: Id[],
  values: (id: Id) => ObjectValues | undefined,
): PageObject[] => {
  const isChosen = chosen(objects, ids)
  return objects.map((object) =>
    isChosen(object) ? ({ ...object, ...values(object.id) } as PageObject) : object,
  )
}

const put = <T extends { id: Id }>(items: Record<Id, T>, added: T[]): Record<Id, T> => ({
  ...items,
  ...Object.fromEntries(added.map((item) => [item.id, item])),
})

const withPages = (book: Book, pages: Page[]): Book => ({ ...book, pages: numbered(pages) })

function deleteStyle(book: Book, styleId: Id, replaceWith: Id): Book {
  const styles = without(Object.values(book.styles), [styleId])
  const stories = Object.values(book.stories).map((story) =>
    story.paragraphs.some((paragraph) => paragraph.styleId === styleId)
      ? {
          ...story,
          paragraphs: story.paragraphs.map((paragraph) =>
            paragraph.styleId === styleId ? { ...paragraph, styleId: replaceWith } : paragraph,
          ),
        }
      : story,
  )
  const restyled = (page: Page): Page =>
    page.numberStyleId === styleId ? { ...page, numberStyleId: replaceWith } : page
  return {
    ...book,
    styles: put({}, styles),
    stories: put({}, stories),
    pageNumbers:
      book.pageNumbers.styleId === styleId
        ? { ...book.pageNumbers, styleId: replaceWith }
        : book.pageNumbers,
    pages: book.pages.map(restyled),
    ...onInsides(book, restyled),
  }
}

function deletePhotos(book: Book, ids: Id[]): Book {
  const photos = without(Object.values(book.photos), ids)
  const gone = new Set(ids)
  const emptied = <T extends Pick<Page, 'background'>>(item: T): T =>
    item.background?.kind === 'photo' && gone.has(item.background.photoId)
      ? { ...item, background: null }
      : item
  const isGone = (object: PageObject) =>
    object.kind === 'photo' && object.photoId !== null && gone.has(object.photoId)
  const cleared = (page: Page): Page =>
    emptied(
      page.objects.some(isGone)
        ? {
            ...page,
            objects: page.objects.map((object) =>
              isGone(object) ? ({ ...object, photoId: null } as PageObject) : object,
            ),
          }
        : page,
    )
  const stories = Object.values(book.stories).map((story) =>
    story.paragraphs.some(({ photoId }) => photoId && gone.has(photoId))
      ? {
          ...story,
          paragraphs: story.paragraphs.map(({ photoId, ...paragraph }) =>
            photoId && !gone.has(photoId) ? { ...paragraph, photoId } : paragraph,
          ),
        }
      : story,
  )
  return {
    ...book,
    stories: put({}, stories),
    photos: put({}, photos),
    theme: book.theme && emptied(book.theme),
    cover: cleared(book.cover),
    pages: book.pages.map(cleared),
    ...onInsides(book, cleared),
    albums: book.albums.map((album) =>
      album.photoIds.some((id) => gone.has(id))
        ? { ...album, photoIds: album.photoIds.filter((id) => !gone.has(id)) }
        : album,
    ),
  }
}

function run(book: Book, command: Command): Book {
  switch (command.type) {
    case 'changeBook':
      return { ...book, ...command.values }
    case 'addPages':
      return withPages(book, book.pages.toSpliced(command.at, 0, ...command.pages))
    case 'deletePages':
      return withPages(book, without(book.pages, command.pageIds))
    case 'movePages':
      return withPages(book, moved(book.pages, command.pageIds, command.to))
    case 'swapPages': {
      const isChosen = chosen(book.pages, command.pageIds)
      const others = book.pages.filter(isChosen).toReversed()
      return withPages(
        book,
        book.pages.map((page) => (isChosen(page) ? (others.shift() ?? page) : page)),
      )
    }
    case 'changePage':
      return onPage(book, command.pageId, (page) => ({ ...page, ...command.values }))
    case 'addObjects':
      return onObjects(book, command.pageId, (objects) =>
        objects.toSpliced(command.at ?? objects.length, 0, ...command.objects),
      )
    case 'changeObjects':
      return onObjects(book, command.pageId, (objects) =>
        changeObjects(objects, Object.keys(command.objects), (id) => command.objects[id]),
      )
    case 'deleteObjects':
      return onObjects(book, command.pageId, (objects) => without(objects, command.objectIds))
    case 'reorderObjects':
      return onObjects(book, command.pageId, (objects) =>
        moved(objects, command.objectIds, command.to),
      )
    case 'groupObjects':
      return onObjects(book, command.pageId, (objects) =>
        changeObjects(objects, command.objectIds, () => ({ groupId: command.groupId })),
      )
    case 'putStories':
      return { ...book, stories: put(book.stories, command.stories) }
    case 'putStyles':
      return { ...book, styles: put(book.styles, command.styles) }
    case 'deleteStyle':
      return deleteStyle(book, command.styleId, command.replaceWith)
    case 'putPhotos':
      return { ...book, photos: put(book.photos, command.photos) }
  }
  return deletePhotos(book, command.photoIds)
}

const storiesShown = (book: Book): Set<Id> =>
  new Set(
    allPages(book).flatMap((page) =>
      page.objects.flatMap((object) => (object.kind === 'text' ? [object.storyId] : [])),
    ),
  )

function withoutLostStories(before: Book, after: Book): Book {
  const shown = storiesShown(after)
  const lost = [...storiesShown(before)].filter(
    (id) => !shown.has(id) && Object.hasOwn(after.stories, id),
  )
  return lost.length
    ? {
        ...after,
        stories: put({}, without(Object.values(after.stories), lost)),
        chapters: after.chapters.filter(({ storyId }) => !storyId || !lost.includes(storyId)),
      }
    : after
}

function withoutLostCaptions(page: Page): Page {
  const ids = idsOf(page.objects)
  const isLost = (object: PageObject) =>
    object.kind === 'photo' && object.captionId !== null && !ids.has(object.captionId)
  return page.objects.some(isLost)
    ? {
        ...page,
        objects: page.objects.map((object) =>
          isLost(object) ? ({ ...object, captionId: null } as PageObject) : object,
        ),
      }
    : page
}

function withoutLostPages(before: Book, after: Book): Book {
  const kept = idsOf(after.pages)
  const remaining = before.pages.filter(({ id }) => kept.has(id))
  const starts = new Set(after.chapters.map((chapter) => chapter.startPageId))
  const chapters = after.chapters.flatMap((chapter) => {
    const page = before.pages.find(({ id }) => id === chapter.startPageId)
    if (!page || kept.has(page.id)) return [chapter]
    const next = remaining.find(({ order }) => order > page.order)
    if (!next || starts.has(next.id)) return []
    starts.add(next.id)
    return [{ ...chapter, startPageId: next.id }]
  })
  const lost = idsOf(before.pages.filter(({ id }) => !kept.has(id)))
  const notes = after.notes.filter((note) => !lost.has(note.pageId))
  return { ...after, chapters, notes }
}

function tidy(before: Book, after: Book, commands: Command[]): Book {
  const types = new Set(commands.map(({ type }) => type))
  const pagesDeleted = types.has('deletePages')
  const isRelinked = commands.some(
    (command) =>
      command.type === 'changeObjects' &&
      Object.values(command.objects).some((values) => 'storyId' in values),
  )
  if (!pagesDeleted && !isRelinked && !types.has('deleteObjects')) return after
  const book = withoutLostStories(before, after)
  const mended = {
    ...book,
    cover: withoutLostCaptions(book.cover),
    pages: book.pages.map(withoutLostCaptions),
    ...onInsides(book, withoutLostCaptions),
  }
  return pagesDeleted ? withoutLostPages(before, mended) : mended
}

const limitsMatter = (from: BookSpec, to: BookSpec) =>
  from.size !== to.size || from.cover !== to.cover || from.paper !== to.paper

export function applyCommands(book: Book, commands: Command[]): Book {
  const next = tidy(book, commands.reduce(run, book), commands)
  const counted = book.pages.length !== next.pages.length || limitsMatter(book.spec, next.spec)
  const problem =
    (isChange(difference(book, next)) ? null : 'A value is missing or out of range') ??
    (counted ? pagesProblem(next) : null) ??
    bookProblem(next)
  if (problem) throw new Error(problem)
  return next
}
