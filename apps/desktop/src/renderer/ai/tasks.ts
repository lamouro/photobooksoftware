import { allPages, type Book, type Id, type Page, type TextBox } from '@photobook/core'
import {
  changesBetween,
  changeSelection,
  chapterScopes,
  factsOnly,
  fieldMark,
  forNaming,
  keyPhotos,
  mostCharacters,
  mostExamples,
  mostPhotosToChoose,
  photosOnPages,
  selectedText,
  type Task,
  type TaskKind,
  type TextSelection,
  type Wording,
  writtenCaptions,
} from '@photobook/ai'
import { words } from './words.ts'

export type TextTarget = { selection: TextSelection; paragraphs: string[] }
export type Tool = Exclude<TaskKind, 'pick'>
export type Asked = {
  kind: Tool
  scope: string
  onlyMissing: boolean
  wording: Omit<Wording, 'examples'>
  amount: number
}

export const toolOf = (kind: TaskKind): Tool => (kind === 'pick' ? 'choose' : kind)

export const textOf = (book: Book, selection: TextSelection): string[] => {
  const story = book.stories[selection.storyId]
  return story ? selectedText(story, selection) : []
}

export const textBoxes = (pages: Page[]): TextBox[] =>
  pages.flatMap(({ objects }) => objects.filter((object) => object.kind === 'text'))

export function wholeStory(book: Book, storyId: Id): TextSelection | null {
  const story = book.stories[storyId]
  if (!story?.paragraphs.length) return null
  const from = { paragraph: 0, offset: 0 }
  const to = { paragraph: story.paragraphs.length - 1, offset: Infinity }
  const last = selectedText(story, { storyId, from, to }).at(-1) ?? ''
  return { storyId, from, to: { ...to, offset: last.length } }
}

function boxOf(book: Book, storyId: Id): { page: Page; box: TextBox } | null {
  for (const page of allPages(book)) {
    const box = textBoxes([page]).find((each) => each.storyId === storyId)
    if (box) return { page, box }
  }
  return null
}

const lengthOf = (paragraphs: string[]): number => paragraphs.join('').length

async function layoutOf(book: Book, storyId: Id) {
  const place = boxOf(book, storyId)
  if (!place) return null
  const { textLayout } = await import('../book/drawing.ts')
  return textLayout(book, place.page, place.box)
}

function withVersion(book: Book, { selection, paragraphs }: TextTarget, version: string[]): Book {
  const story = book.stories[selection.storyId]
  if (!story) return book
  const changes = paragraphs.map((text, index) => changesBetween(text, version[index] ?? text))
  const changed = changeSelection(story, selection, changes)
  return { ...book, stories: { ...book.stories, [story.id]: changed } }
}

export async function longestFitting(
  book: Book,
  target: TextTarget,
  versions: string[][],
): Promise<{ version: string[]; fits: boolean }> {
  const longestFirst = versions.toSorted((a, b) => lengthOf(b) - lengthOf(a))
  for (const version of longestFirst) {
    const layout = await layoutOf(withVersion(book, target, version), target.selection.storyId)
    if (layout && !layout.overflow) return { version, fits: true }
  }
  return { version: longestFirst.at(-1) ?? target.paragraphs, fits: false }
}

async function fitTask(book: Book, { selection, paragraphs }: TextTarget): Promise<Task | string> {
  const whole = wholeStory(book, selection.storyId)
  const layout = await layoutOf(book, selection.storyId)
  if (!whole || !layout) return words.nothing.fit
  const texts = textOf(book, whole)
  const { overflow, lines, frame } = layout
  const total = lengthOf(texts)
  const shown = overflow
    ? lengthOf(texts.slice(0, overflow.paragraph)) + overflow.offset
    : total *
      (((frame.height - 2 * frame.inset) * frame.columns) /
        lines.reduce((sum, { height }) => sum + height, 1))
  const selected = lengthOf(paragraphs)
  const room = Math.floor(shown - (total - selected))
  if (!overflow && room < selected * 1.1) return words.full
  return {
    kind: 'fit',
    paragraphs,
    direction: overflow ? 'shorten' : 'lengthen',
    characters: Math.min(mostCharacters, Math.max(1, room)),
  }
}

export function pagesIn(book: Book, scope: string, pageIds: Id[]): Page[] {
  const pages = allPages(book)
  return scope === 'page' ? pages.filter(({ id }) => pageIds.includes(id)) : pages
}

export async function taskFor(
  book: Book,
  pageIds: Id[],
  { kind, scope, onlyMissing, wording: asked, amount }: Asked,
  target: TextTarget | null,
): Promise<Task | string> {
  const examples = asked.style === 'match' ? writtenCaptions(book).slice(0, mostExamples) : []
  const wording = { ...asked, examples }
  const chapters = chapterScopes(book)
  const nothing = words.nothing[kind]
  if (kind === 'captions') {
    const inChapter = chapters.find(({ id }) => id === scope)?.photoIds
    const photoIds = (inChapter ?? photosOnPages(pagesIn(book, scope, pageIds))).filter((id) => {
      const photo = book.photos[id]
      return photo && !(onlyMissing && photo.caption.trim())
    })
    return photoIds.length ? { kind, photoIds, wording } : nothing
  }
  if (kind === 'chapters') {
    return chapters.length ? { kind, chapters: forNaming(chapters), wording } : nothing
  }
  if (kind === 'titles') {
    const photoIds = keyPhotos(book)
    const isEmpty = !photoIds.length && !chapters.length
    return isEmpty ? nothing : { kind, chapters: factsOnly(chapters), photoIds, wording }
  }
  if (kind === 'intro') {
    const isEmpty = !chapters.length && !wording.notes.trim()
    return isEmpty ? nothing : { kind, chapters: factsOnly(chapters), wording }
  }
  if (kind === 'choose') {
    const photoIds = Object.values(book.photos)
      .filter(({ hidden }) => !hidden)
      .toSorted((a, b) => (a.takenAt ?? '9').localeCompare(b.takenAt ?? '9'))
      .slice(0, mostPhotosToChoose)
      .map(({ id }) => id)
    return photoIds.length ? { kind, photoIds, amount: Math.min(amount, photoIds.length) } : nothing
  }
  if (!target?.paragraphs.some((text) => text.replaceAll(fieldMark, '').trim())) return nothing
  if (lengthOf(target.paragraphs) > mostCharacters) return words.tooLong
  return kind === 'tidy' ? { kind, paragraphs: target.paragraphs } : fitTask(book, target)
}
