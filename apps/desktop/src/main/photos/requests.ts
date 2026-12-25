import { appendFileSync, existsSync, readdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { BrowserWindow, dialog, utilityProcess, type WebContents } from 'electron'
import { type Guard, type Id, isFlag, isId, isOneOf, isText, type Photo } from '@photobook/core'
import type { Thread } from '@photobook/photos'
import {
  type ImportProgress,
  type ImportSummary,
  photoChannels as channels,
} from '../../shared/photos.ts'
import type { Library } from '../books/library.ts'
import type { Places } from '../places.ts'
import { handle } from '../requests.ts'
import type { SettingsStore } from '../settings.ts'
import { analyseBook } from './analysing.ts'
import { importInto } from './importing.ts'
import { checkSources, findSources, readNewVersion } from './sources.ts'

const worker = join(import.meta.dirname, '../photos/worker.js')
const endings =
  'jpg jpeg jpe jfif png webp heic heif hif tif tiff avif bmp gif cr2 cr3 nef arw dng raf rw2 orf zip'
const isPath = isText(40_000)
const isPaths: Guard<string[]> = (value): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.length <= 100_000 && value.every(isPath)

function startAnalyst(): Thread {
  const child = utilityProcess.fork(worker, [], { serviceName: 'Photo analysis', stdio: 'inherit' })
  const note = (words: string) => appendFileSync('/tmp-probe.txt'.replace('/tmp-probe.txt', process.env.PROBE ?? 'probe.txt'), `${Date.now()} main ${child.pid} ${words}\n`)
  note('fork')
  child.on('spawn', () => note('spawn'))
  child.on('exit', (code) => note(`exit ${code}`))
  child.on('error', (type, location) => note(`error ${type} ${location}`))
  child.on('message', () => note('message'))
  const terminate = () => { note('kill'); return Promise.resolve(Number(child.kill())) }
  return Object.assign(child, { terminate })
}

export type PhotoAdder = {
  add: (
    sender: WebContents,
    id: Id,
    paths: string[],
    options?: {
      sourceKind: 'google' | 'pdf' | 'phone'
      onProgress?: (progress: ImportProgress) => void
    },
  ) => Promise<ImportSummary>
  cancel: (id: Id) => void
}
type Run = { controller: AbortController; last: Promise<unknown>; seen: Map<string, Id> }

async function ask(sender: WebContents, kind: 'files' | 'folder'): Promise<string[] | undefined> {
  const window = BrowserWindow.fromWebContents(sender)
  if (!window) return undefined
  const { filePaths } = await dialog.showOpenDialog(
    window,
    kind === 'folder'
      ? { properties: ['openDirectory', 'multiSelections'] }
      : {
          properties: ['openFile', 'multiSelections'],
          filters: [
            { name: 'Photos and Google downloads', extensions: endings.split(' ') },
            { name: 'All files', extensions: ['*'] },
          ],
        },
  )
  return filePaths.length ? filePaths : undefined
}

export function answerPhotos(
  library: Library,
  settings: SettingsStore,
  places: Places,
  unpackIn: string,
): PhotoAdder {
  const runs = new Map<Id, Run>()
  for (const name of existsSync(unpackIn) ? readdirSync(unpackIn) : [])
    void rm(join(unpackIn, name), { recursive: true, force: true }).catch(() => {})

  const add: PhotoAdder['add'] = async (sender, id, paths, options) => {
    const session = library.own(sender, id)
    places.remember(paths)
    const send = (channel: string, value: ImportProgress | Photo[]) => {
      if (!sender.isDestroyed()) sender.send(channel, value)
    }
    const { controller, last, seen } = runs.get(id) ?? {
      controller: new AbortController(),
      last: Promise.resolve(),
      seen: new Map<string, Id>(),
    }
    const stop = () => controller.abort()
    sender.once('destroyed', stop)
    const work = last.then(() =>
      importInto(session, paths, {
        worker,
        seen,
        skipDuplicates: settings.current.skipDuplicates,
        autoEnhance: settings.current.autoEnhance,
        signal: controller.signal,
        onProgress: (progress) => send(channels.progress, progress),
        onAdded: (photos) => send(channels.added, photos),
        unpackIn,
        ...options,
      }),
    )
    const run = { controller, seen, last: work.catch(() => {}) }
    runs.set(id, run)
    try {
      return await work
    } finally {
      if (!sender.isDestroyed()) sender.off('destroyed', stop)
      if (runs.get(id) === run) runs.delete(id)
    }
  }

  function cancel(id: Id): void {
    runs.get(id)?.controller.abort()
    runs.delete(id)
  }

  handle(channels.choose, [isId, isOneOf('files', 'folder')], async (sender, id, kind) => {
    library.own(sender, id)
    const paths = await ask(sender, kind)
    return paths ? add(sender, id, paths) : null
  })
  handle(channels.add, [isId, isPaths], (sender, id, paths) => add(sender, id, paths))
  handle(channels.cancel, [isId], (sender, id) => {
    library.own(sender, id)
    cancel(id)
  })
  const held = new Map<Id, { waiting: Promise<void>; release: () => void }>()
  const analysing = new Set<Id>()
  handle(channels.hold, [isId, isFlag], (sender, id, isHeld) => {
    library.own(sender, id)
    held.get(id)?.release()
    held.delete(id)
    if (isHeld && analysing.has(id)) {
      const { promise, resolve } = Promise.withResolvers<void>()
      held.set(id, { waiting: promise, release: resolve })
    }
  })
  handle(channels.analyse, [isId], async (sender, id) => {
    const session = library.own(sender, id)
    const controller = new AbortController()
    const stop = () => {
      controller.abort()
      held.get(id)?.release()
      held.delete(id)
    }
    sender.once('destroyed', stop)
    analysing.add(id)
    try {
      return await analyseBook(session, {
        worker: startAnalyst,
        signal: controller.signal,
        ready: () => held.get(id)?.waiting,
        onAnalysed: (changes, progress) => {
          if (!sender.isDestroyed()) sender.send(channels.analysed, { changes, progress })
        },
      })
    } finally {
      analysing.delete(id)
      if (!sender.isDestroyed()) sender.off('destroyed', stop)
    }
  })
  handle(channels.check, [isId], (sender, id) => {
    const session = library.own(sender, id)
    void session.storeOriginals(true)
    return checkSources(session)
  })
  handle(channels.find, [isId], async (sender, id) => {
    const session = library.own(sender, id)
    const paths = await ask(sender, 'folder')
    if (!paths) return null
    places.remember(paths)
    return findSources(session, paths)
  })
  handle(channels.update, [isId, isId], (sender, id, photoId) => {
    const session = library.own(sender, id)
    return readNewVersion(session, session.book.photos[photoId], worker)
  })
  return { add, cancel }
}
