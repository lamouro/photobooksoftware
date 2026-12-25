import type { Book, Id, Photo } from './book.ts'
import { type Analyses, recrop } from './auto-crop.ts'
import { applyChange, type Change, difference } from './change.ts'
import { applyCommands, type Command, commandName } from './commands.ts'

export type Step = { name: string; forward: Change; reverse: Change }
type Scored = Pick<Photo, 'aiScore' | 'aiTried'>
export type History = {
  book: Book
  steps: Step[]
  position: number
  merging: { key: string; at: number; before: Book } | null
  analysed?: Analyses
  scored?: Record<Id, Scored>
}
export type EditOptions = {
  name?: string
  merge?: { key: string; pause?: number }
  now?: number
}

export const startHistory = (book: Book): History => ({
  book,
  steps: [],
  position: 0,
  merging: null,
})

export function edit(
  history: History,
  commands: Command[],
  { name = commandName(commands[0]), merge, now = Date.now() }: EditOptions = {},
): History {
  const book = applyCommands(history.book, commands)
  const { merging, position } = history
  const merges =
    merging && merge?.key === merging.key && now - merging.at <= (merge.pause ?? Infinity)
  const before = merges ? merging.before : history.book
  const start = merges ? position - 1 : position
  const step = { name, forward: difference(before, book), reverse: difference(book, before) }
  return {
    ...history,
    book,
    steps: [...history.steps.slice(0, start), step],
    position: start + 1,
    merging: merge ? { key: merge.key, at: now, before } : null,
  }
}

function withScores(book: Book, scored: Record<Id, Scored>): Book {
  const missing = Object.entries(scored).filter(([id]) => {
    const photo = book.photos[id]
    return photo && !photo.aiScore && !photo.aiTried
  })
  return missing.length ? withPhotos(book, missing) : book
}

export function jump(history: History, to: number): History {
  const { steps } = history
  const position = Math.max(0, Math.min(to, steps.length))
  const changes =
    position < history.position
      ? steps
          .slice(position, history.position)
          .toReversed()
          .map((step) => step.reverse)
      : steps.slice(history.position, position).map((step) => step.forward)
  return changes.length
    ? {
        ...history,
        position,
        merging: null,
        book: withScores(
          recrop(changes.reduce(applyChange, history.book), history.analysed ?? {}),
          history.scored ?? {},
        ),
      }
    : history
}

export const undo = (history: History): History => jump(history, history.position - 1)
export const redo = (history: History): History => jump(history, history.position + 1)

const withPhotos = (book: Book, changes: [Id, Partial<Photo>][]): Book =>
  applyChange(book, { ...difference(book, book), photos: Object.fromEntries(changes) })

export function changePhotosQuietly(history: History, photos: Record<Id, Partial<Photo>>): History {
  const { book, merging } = history
  const isShared = ([id]: [Id, unknown]) =>
    !merging || Object.hasOwn(merging.before.photos, id) === Object.hasOwn(book.photos, id)
  const changes = Object.entries(photos)
  const arrived: Analyses = Object.fromEntries(
    changes.flatMap(([id, { analysis }]) =>
      analysis ? [[id, book.photos[id]?.analysis ?? null]] : [],
    ),
  )
  return {
    ...history,
    book: recrop(withPhotos(book, changes), arrived),
    analysed: { ...arrived, ...history.analysed },
    scored: {
      ...history.scored,
      ...Object.fromEntries(
        changes.flatMap(([id, { aiScore, aiTried }]): [Id, Scored][] =>
          aiScore ? [[id, { aiScore }]] : aiTried ? [[id, { aiTried }]] : [],
        ),
      ),
    },
    merging: merging && {
      ...merging,
      before: recrop(withPhotos(merging.before, changes.filter(isShared)), arrived),
    },
  }
}
