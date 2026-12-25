import { readFile } from 'node:fs/promises'
import {
  allPages,
  applyCommands,
  type Book,
  createBook,
  type Id,
  includedProfiles,
  linkedBoxes,
  makeSpec,
  newId,
  type Paragraph,
  type SizeId,
  type TextBox,
} from '@photobook/core'
import { layoutBox } from '@photobook/render'
import { Fonts, paragraphText } from '@photobook/text'
import { keepInStep, placeText } from '../src/index.ts'
import { plainText } from '../src/objects.ts'

export const fonts = new Fonts()

const spoken =
  'the quick brown fox considers extraordinary circumstances while wandering about harbour, village and mountain paths without further explanation or sufficient daylight'.split(
    ' ',
  )

export const sentence = (words: number, from: number): string =>
  Array.from({ length: words }, (_, at) => `${spoken[(from + at * 7) % 21]}${from + at}`).join(' ')

export const prose = (count: number, words = 80): Paragraph[] =>
  Array.from({ length: count }, (_, index) => ({
    styleId: 'body',
    look: { align: 'justify' },
    runs: [{ text: `${sentence(words, index * words)}.` }],
  }))

export async function tradeBook(size: SizeId = 'trade-6x9'): Promise<Book> {
  const profile = includedProfiles[0]!
  const book = createBook(makeSpec({ size, cover: 'softcover', paper: 'standard', profile }))
  await fonts.load(book.styles, [], (file) => readFile(`packages/text/fonts/${file}`))
  return book
}

export async function textBook(paragraphs: Paragraph[], size?: SizeId): Promise<Book> {
  const book = await tradeBook(size)
  return applyCommands(book, placeText(book, paragraphs, book.pages[0]!.id, fonts).commands)
}

export const inStep = (book: Book): Book => applyCommands(book, keepInStep(book, fonts))
export const storyOf = (book: Book) => Object.values(book.stories).find((story) => story.addsPages)!

export function withBoxes(
  paragraphs: Paragraph[],
  sizes: { width: number; height: number; page: number }[],
  book: Book,
): Book {
  const storyId = newId()
  return applyCommands(book, [
    { type: 'putStories', stories: [{ id: storyId, paragraphs }] },
    ...sizes.map(({ page, ...size }) => ({
      type: 'addObjects' as const,
      pageId: book.pages[page]!.id,
      objects: [{ ...plainText, x: 40, y: 40, ...size, id: newId(), storyId }],
    })),
  ])
}

export const linesIn = (book: Book, storyId: Id) =>
  linkedBoxes(book, storyId).map(({ page, box }) => layoutBox(book, page, box, fonts))

export const drawnLetters = (book: Book, storyId: Id): string =>
  linesIn(book, storyId)
    .flatMap(({ lines }) => lines.filter(({ fits }) => fits))
    .flatMap(({ runs }) => runs.map(({ text }) => text))
    .join('')
    .replaceAll(/[\s-]/g, '')

export const storyLetters = (book: Book, storyId: Id): string =>
  book.stories[storyId]!.paragraphs.map(paragraphText).join('').replaceAll(/[\s-]/g, '')

export const firstBox = (book: Book): TextBox =>
  allPages(book)
    .flatMap(({ objects }) => objects)
    .find((object) => object.kind === 'text')!
