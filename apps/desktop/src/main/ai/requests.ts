import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { BrowserWindow, clipboard, safeStorage, shell, type WebContents } from 'electron'
import { type Book, type Id, isFlag, isId, isOneOf, isShape, orNull } from '@photobook/core'
import {
  costOf,
  estimateCost,
  isTask,
  longestSide,
  type Problem,
  type Provider,
  ProviderError,
  runTask,
  type Suggestion,
  type Task,
  type Usage,
  usualPickModel,
} from '@photobook/ai'
import { claude } from '@photobook/ai/claude'
import { localModels, ollama } from '@photobook/ai/ollama'
import { Shrinker } from '@photobook/photos'
import {
  type AiChoices,
  aiChannels as channels,
  type AiEstimate,
  type AiPage,
  type AiProgress,
  type AiRequest,
  type AiResult,
  type AiState,
} from '../../shared/ai.ts'
import type { Library } from '../books/library.ts'
import type { Log } from '../log.ts'
import { handle } from '../requests.ts'
import { AiStore, isChoices } from './ai-store.ts'
import { KeyStore } from './key-store.ts'

type Captions = Extract<Task, { kind: 'captions' }>
type Prepared = { task: Task; wordings: Map<Id, string>; saved: Suggestion[] }

const worker = join(import.meta.dirname, '../photos/worker.js')
const pages: Record<AiPage, string> = {
  keys: 'https://platform.claude.com/settings/keys',
  billing: 'https://platform.claude.com/settings/billing',
  ollama: 'https://ollama.com/download',
}
const isRequest = isShape({ task: isTask, startOver: isFlag })

function wordingsOf(book: Book, { photoIds, wording }: Captions): Map<Id, string> {
  const { examples: _examples, ...asked } = wording
  return new Map(
    photoIds.flatMap((id) => {
      const photo = book.photos[id]
      const about = JSON.stringify([asked, photo?.fingerprint])
      return photo ? [[id, createHash('sha256').update(about).digest('hex')]] : []
    }),
  )
}

const photosOf = (task: Task): Id[] => {
  if (task.kind === 'chapters') return task.chapters.flatMap(({ photoIds }) => photoIds)
  return 'photoIds' in task ? task.photoIds : []
}

const problemOf = (error: unknown): Problem => {
  if (error instanceof ProviderError) return error.problem
  throw error
}

const isLocal = ({ service }: AiChoices) => service === 'ollama'
const modelFor = ({ kind }: Task, { model, pickModel }: AiChoices) =>
  kind === 'pick' ? (pickModel ?? usualPickModel) : model

function changed(): void {
  for (const { webContents } of BrowserWindow.getAllWindows()) webContents.send(channels.changed)
}

export function answerAi(
  library: Library,
  log: Log,
  { folder, isOffline }: { folder: string; isOffline: () => boolean },
): void {
  const store = new AiStore(folder)
  const keys = new KeyStore(join(folder, 'key.json'), safeStorage)
  const running = new Map<Id, AbortController>()

  async function provider(choices: AiChoices): Promise<Provider> {
    if (isOffline()) throw new ProviderError('offline')
    if (isLocal(choices))
      return ollama(choices.localModel ?? '', (input, init) => fetch(input, init))
    const key = await keys.read()
    if (!key) throw new ProviderError('noKey')
    return claude(key, (input, init) => fetch(input, init))
  }

  function prepare(book: Book, { task, startOver }: AiRequest): Prepared {
    if (task.kind !== 'captions') return { task, wordings: new Map(), saved: [] }
    const wordings = wordingsOf(book, task)
    const saved = startOver ? [] : store.captions(book.id, wordings)
    const done = new Set(saved.map((each) => each.photoId))
    const photoIds = [...wordings.keys()].filter((id) => !done.has(id))
    return { task: { ...task, photoIds }, wordings, saved }
  }

  function estimate(book: Book, request: AiRequest): AiEstimate {
    const { task, saved } = prepare(book, request)
    return {
      photos: photosOf(task).length,
      saved: saved.length,
      cost: isLocal(store.choices)
        ? 0
        : estimateCost(modelFor(task, store.choices), task, (id) => book.photos[id]),
    }
  }

  async function run(sender: WebContents, id: Id, request: AiRequest): Promise<AiResult> {
    if (running.has(id)) throw new Error('This book is already waiting for suggestions')
    const session = library.own(sender, id)
    const { book } = session
    const { task, wordings, saved } = prepare(book, request)
    const { choices } = store
    const suggestions: Suggestion[] = [...saved]
    const controller = new AbortController()
    const stop = () => controller.abort()
    const send = (progress: AiProgress) => {
      if (!sender.isDestroyed()) sender.send(channels.progress, progress)
    }
    const shrinker = new Shrinker(worker, longestSide)
    running.set(id, controller)
    sender.once('destroyed', stop)
    try {
      const result = await runTask({
        task,
        model: modelFor(task, choices),
        provider: {
          ask: async (model, question) => (await provider(choices)).ask(model, question),
        },
        picture: async (photoId) => {
          const photo = book.photos[photoId]
          const preview = photo && session.photos.read(photo.fingerprint, 'preview')
          return preview && shrinker.small(preview)
        },
        budget: () =>
          isLocal(choices) ? Infinity : (store.choices.limit ?? Infinity) - store.spentOn(book.id),
        onSpent: (cost) => {
          store.spend(cost, book.id)
          changed()
        },
        onSuggestions: (found) => {
          suggestions.push(...found)
          store.saveCaptions(book.id, wordings, found)
        },
        onProgress: (progress) => send({ ...progress, suggestions }),
        signal: controller.signal,
        sleep: async (time, signal) => {
          await setTimeout(time, undefined, { signal })
        },
      })
      log.write(`Suggestions ended: ${result.ending}`)
      return { ...result, suggestions }
    } catch (error) {
      return { ending: problemOf(error), skipped: [], suggestions }
    } finally {
      sender.off('destroyed', stop)
      running.delete(id)
      await shrinker.close()
    }
  }

  async function test(): Promise<Problem | null> {
    try {
      const { choices } = store
      const usage: Usage[] = await (await provider(choices)).test(choices.model)
      store.spend(usage.reduce((sum, each) => sum + costOf(each), 0))
      changed()
      return null
    } catch (error) {
      return problemOf(error)
    }
  }

  handle(channels.state, [orNull(isId)], (sender, id): AiState => {
    const spentOnBook = id ? store.spentOn(library.own(sender, id).book.id) : 0
    const { spentThisMonth, choices } = store
    const keyEnd = keys.end
    const isReady = Boolean(isLocal(choices) ? choices.localModel : keyEnd)
    return { ...choices, keyEnd, isReady, spentThisMonth, spentOnBook }
  })
  handle(channels.change, [isChoices], (_sender, values) => {
    store.change(values)
    changed()
  })
  handle(channels.pasteKey, [], async () => {
    const reply = await keys.put(await clipboard.readText())
    changed()
    return reply
  })
  handle(channels.removeKey, [], () => {
    keys.remove()
    changed()
  })
  handle(channels.test, [], test)
  handle(channels.models, [], async () =>
    provider(store.choices)
      .then(({ models }) => models())
      .catch(() => []),
  )
  handle(channels.localModels, [], () =>
    isOffline() ? 'offline' : localModels((input, init) => fetch(input, init)).catch(problemOf),
  )
  handle(channels.openPage, [isOneOf('keys', 'billing', 'ollama')], (_sender, page) =>
    shell.openExternal(pages[page]),
  )
  handle(channels.estimate, [isId, isRequest], (sender, id, request) =>
    estimate(library.own(sender, id).book, request),
  )
  handle(channels.run, [isId, isRequest], run)
  handle(channels.cancel, [isId], (sender, id) => {
    library.own(sender, id)
    running.get(id)?.abort()
  })
}
