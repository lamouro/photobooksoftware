import { allPages, applyCommands, type Book, type Command, type Id } from '@photobook/core'
import {
  type Draft,
  draftBook,
  type DraftChoices,
  notInBook,
  shrinkToFit,
} from '@photobook/layouts'
import { fonts, loadFonts } from '../../fonts.ts'

export async function withFittedText(
  book: Book,
  commands: Command[],
  isKept: (pageId: Id) => boolean = () => false,
): Promise<Command[]> {
  const next = applyCommands(book, commands)
  await loadFonts(next)
  const shrunk = allPages(next)
    .filter(({ id, objects }) => !isKept(id) && objects.some(({ kind }) => kind === 'text'))
    .flatMap(({ id }): Command[] => shrinkToFit(next, id, fonts))
  return [...commands, ...shrunk]
}

export async function draftWith(book: Book, choices: DraftChoices): Promise<Draft> {
  const draft = draftBook(book, choices)
  const before = new Set(book.pages.map(({ id }) => id))
  return {
    ...draft,
    leftOut: notInBook(draft.leftOut),
    commands: await withFittedText(book, draft.commands, (id) => before.has(id)),
  }
}

export const unlocked = (book: Book): Book => ({
  ...book,
  pages: book.pages.map((page) => ({ ...page, locked: false })),
  cover: { ...book.cover, objects: [], layoutId: null, locked: false },
})

export function photosChosen({ photos }: Book, selection: ReadonlySet<Id>): Id[] | null {
  const chosen = [...selection].filter((id) => photos[id])
  return chosen.length > 1 ? chosen : null
}

export const hasPages = ({ pages }: Book): boolean =>
  pages.some(({ objects, background }) => objects.length || background)
