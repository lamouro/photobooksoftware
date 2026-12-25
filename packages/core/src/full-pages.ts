import type { Book, Id, Page, PhotoFrame } from './book.ts'
import type { Command } from './commands.ts'
import { blankPage, newId } from './create.ts'
import { plainCrop } from './crop.ts'
import { plainLook } from './frames.ts'
import { bleedBox, pageSheet } from './sheet.ts'

const isFree = ({ objects, locked }: Page) => !objects.length && !locked

export function fillPages(book: Book, photoIds: Id[]): { commands: Command[]; first: Page } {
  const start = book.pages.findLastIndex((page) => !isFree(page)) + 1
  const missing = Math.max(0, start + photoIds.length - book.pages.length)
  const odd = (book.pages.length + missing) % 2
  const added = Array.from({ length: missing + odd }, () => blankPage())
  const grown = { ...book, pages: [...book.pages, ...added] }
  const pages = grown.pages.slice(start, start + photoIds.length)
  const [first] = pages
  if (!first) throw new Error('There is nothing to place')
  const frameOn = (page: Page, photoId: Id): PhotoFrame => ({
    ...bleedBox(pageSheet(grown, page)),
    id: newId(),
    kind: 'photo',
    photoId,
    angle: 0,
    groupId: null,
    locked: false,
    hidden: false,
    name: null,
    crop: plainCrop,
    shape: 'rectangle',
    cornerRadius: 0,
    border: null,
    shadow: null,
    look: plainLook,
    background: null,
    captionId: null,
  })
  return {
    first,
    commands: [
      ...(added.length ? [{ type: 'addPages' as const, at: book.pages.length, pages: added }] : []),
      ...pages.flatMap((page, index): Command[] => [
        { type: 'changePage', pageId: page.id, values: { numberHidden: true } },
        { type: 'addObjects', pageId: page.id, objects: [frameOn(page, photoIds[index] ?? '')] },
      ]),
    ],
  }
}
