import type { Book, Id, Photo } from './book.ts'
import { type Change, difference } from './change.ts'
import type { Command } from './commands.ts'
import {
  changePhotosQuietly,
  edit,
  type EditOptions,
  type History,
  jump,
  redo,
  startHistory,
  undo,
} from './history.ts'

declare const setTimeout: (work: () => void, delay: number) => unknown

export type SaveFailure = 'full' | 'moved' | 'changedElsewhere' | 'viewing' | 'failed'
export type SaveReply = { saved: true; lowSpace: boolean } | { saved: false; reason: SaveFailure }
export type Save = (change: Change) => Promise<SaveReply | null>
export type EditorState = {
  history: History
  status: 'saved' | 'saving' | 'failed'
  failure: SaveFailure | null
  lowSpace: boolean
}

const saveDelay = 200
const failed: SaveReply = { saved: false, reason: 'failed' }

export function createEditor(book: Book, save: Save) {
  const listeners = new Set<() => void>()
  let state: EditorState = {
    history: startHistory(book),
    status: 'saved',
    failure: null,
    lowSpace: false,
  }
  let saved = book
  let waiting = false
  let sending: Promise<boolean> | null = null

  const update = (changes: Partial<EditorState>) => {
    state = { ...state, ...changes }
    for (const listener of listeners) listener()
  }

  async function send(using: Save): Promise<boolean> {
    const sent = state.history.book
    const reply = await using(difference(saved, sent)).catch(() => failed)
    if (!reply?.saved) {
      update({ status: 'failed', failure: reply?.reason ?? state.failure ?? 'failed' })
      return false
    }
    saved = sent
    const status = state.history.book === saved ? 'saved' : 'saving'
    update({ status, failure: null, lowSpace: reply.lowSpace })
    if (state.history.book !== saved) saveSoon()
    return true
  }

  function start(using: Save): Promise<boolean> {
    sending ??= send(using).finally(() => {
      sending = null
    })
    return sending
  }

  async function flush(): Promise<boolean> {
    await sending
    return state.history.book === saved || start(save)
  }

  function saveSoon(): void {
    if (waiting) return
    waiting = true
    setTimeout(() => {
      waiting = false
      if (!state.failure) void flush()
    }, saveDelay)
  }

  function show(next: History): boolean {
    if (next.book === state.history.book) return false
    update({ history: next, status: state.failure ? 'failed' : 'saving' })
    saveSoon()
    return true
  }

  const unlessPaused = (next: (history: History) => History): boolean =>
    !state.failure && show(next(state.history))

  return {
    state: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    edit: (commands: Command[], options?: EditOptions) =>
      unlessPaused((history) => edit(history, commands, options)),
    undo: () => unlessPaused(undo),
    redo: () => unlessPaused(redo),
    jump: (to: number) => unlessPaused((history) => jump(history, to)),
    changePhotosQuietly: (photos: Record<Id, Partial<Photo>>) =>
      show(changePhotosQuietly(state.history, photos)),
    flush,
    retry: async (using: Save = save) => {
      await sending
      return start(using)
    },
  }
}

export type Editor = ReturnType<typeof createEditor>
