import { applyCommands, type Book, type Command, type Id } from '@photobook/core'
import { type Draft, draftBook, type DraftChoices, shrinkToFit } from '@photobook/layouts'
import { readFont } from '../../fonts.ts'
import { pageFonts } from '../pages/draw.ts'

export async function withFittedText(
  book: Book,
  commands: Command[],
  isKept: (pageId: Id) => boolean = () => false,
): Promise<Command[]> {
  const next = applyCommands(book, commands)
  await pageFonts.load(next.styles, Object.values(next.stories), readFont)
  const shrunk = [next.cover, ...next.pages]
    .filter(({ id, objects }) => !isKept(id) && objects.some(({ kind }) => kind === 'text'))
    .flatMap(({ id }): Command[] => shrinkToFit(next, id, pageFonts))
  return [...commands, ...shrunk]
}

export async function draftWith(book: Book, choices: DraftChoices): Promise<Draft> {
  const draft = draftBook(book, choices)
  const before = new Set(book.pages.map(({ id }) => id))
  return { ...draft, commands: await withFittedText(book, draft.commands, (id) => before.has(id)) }
}

export const hasPages = ({ pages }: Book): boolean =>
  pages.some(({ objects, background }) => objects.length || background)
