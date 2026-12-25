import type { Book, Id, Page, TextBox } from './book.ts'
import { allPages } from './change.ts'

export type LinkedBox = { page: Page; box: TextBox }

type Known = Pick<Book, 'cover' | 'insideCovers'> & { links: Map<Id, LinkedBox[]> }

const known = new WeakMap<Page[], Known>()
const none: LinkedBox[] = []

export function linkedBoxes(book: Book, storyId: Id): LinkedBox[] {
  const found = known.get(book.pages)
  const { cover, insideCovers } = book
  if (found?.cover === cover && found.insideCovers === insideCovers)
    return found.links.get(storyId) ?? none
  const all = allPages(book).flatMap((page) =>
    page.objects.flatMap((box) => (box.kind === 'text' && !box.hidden ? [{ page, box }] : [])),
  )
  const links = Map.groupBy(all, ({ box }) => box.storyId)
  known.set(book.pages, { cover, links, ...(insideCovers && { insideCovers }) })
  return links.get(storyId) ?? none
}

export const isLinked = (book: Book, storyId: Id): boolean => linkedBoxes(book, storyId).length > 1
