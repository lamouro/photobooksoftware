import type { Book, Id, Page, TextBox } from './book.ts'
import { allPages } from './change.ts'

export type LinkedBox = { page: Page; box: TextBox }

const known = new WeakMap<Page[], { cover: Page; links: Map<Id, LinkedBox[]> }>()
const none: LinkedBox[] = []

export function linkedBoxes(book: Book, storyId: Id): LinkedBox[] {
  const found = known.get(book.pages)
  if (found?.cover === book.cover) return found.links.get(storyId) ?? none
  const all = allPages(book).flatMap((page) =>
    page.objects.flatMap((box) => (box.kind === 'text' && !box.hidden ? [{ page, box }] : [])),
  )
  const links = Map.groupBy(all, ({ box }) => box.storyId)
  known.set(book.pages, { cover: book.cover, links })
  return links.get(storyId) ?? none
}

export const isLinked = (book: Book, storyId: Id): boolean => linkedBoxes(book, storyId).length > 1
