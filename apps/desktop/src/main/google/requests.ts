import { setTimeout } from 'node:timers/promises'
import { BrowserWindow, clipboard, dialog, safeStorage, shell, type WebContents } from 'electron'
import { type Id, isId, isOneOf, isText } from '@photobook/core'
import {
  googleChannels as channels,
  type GoogleKeyFile,
  type GooglePage,
  type GoogleResult,
  type GoogleStage,
} from '../../shared/google.ts'
import { type ImportProgress, photoChannels } from '../../shared/photos.ts'
import type { Library } from '../books/library.ts'
import type { Log } from '../log.ts'
import type { PhotoAdder } from '../photos/requests.ts'
import { handle } from '../requests.ts'
import { Account } from './account.ts'
import { Adding } from './adding.ts'
import { GoogleError, type Net } from './net.ts'

type Running = { controller: AbortController; address: string }
type Options = { folder: string; unpackIn: string; isOffline: () => boolean }

const console = 'https://console.cloud.google.com/'
const pages: Record<GooglePage, string> = {
  key: `${console}auth/overview/personal`,
  api: `${console}apis/library/photospicker.googleapis.com`,
  access: 'https://myaccount.google.com/connections',
}
const timeToRevoke = 10_000

function changed(): void {
  for (const { webContents } of BrowserWindow.getAllWindows()) webContents.send(channels.changed)
}

export function answerGoogle(
  library: Library,
  photos: PhotoAdder,
  log: Log,
  { folder, unpackIn, isOffline }: Options,
): void {
  const running = new Map<number, Running>()
  const net: Net = {
    fetch: (input, init) => fetch(input, init),
    sleep: (time, signal) => setTimeout(time, undefined, { signal }),
    isOffline,
    open: async (address, signal) => {
      const found = [...running.values()].find(({ controller }) => controller.signal === signal)
      if (found) found.address = address
      await shell.openExternal(address).catch(() => {
        throw new GoogleError('failed')
      })
    },
  }
  const account = new Account(folder, safeStorage, net)
  const adding = new Adding(account, net, unpackIn)

  async function run<T>(sender: WebContents, work: (signal: AbortSignal) => Promise<T>) {
    const { id } = sender
    if (running.has(id)) throw new Error('This window is already waiting for Google')
    const controller = new AbortController()
    const stop = () => controller.abort()
    running.set(id, { controller, address: '' })
    sender.once('destroyed', stop)
    try {
      return await work(controller.signal)
    } finally {
      running.delete(id)
      if (!sender.isDestroyed()) sender.off('destroyed', stop)
      changed()
    }
  }

  function add(sender: WebContents, bookId: Id): Promise<GoogleResult> {
    library.own(sender, bookId)
    const send = (channel: string, value: GoogleStage | ImportProgress) => {
      if (!sender.isDestroyed()) sender.send(channel, value)
    }
    sender.once('destroyed', () => adding.leave(bookId))
    return run(sender, async (signal) => {
      signal.addEventListener('abort', () => photos.cancel(bookId))
      const result = await adding.run({
        bookId,
        signal,
        onStage: (stage) => send(channels.stage, stage),
        onProgress: (progress) => send(photoChannels.progress, progress),
        add: (paths, onProgress) =>
          photos.add(sender, bookId, paths, { sourceKind: 'google', onProgress }),
      })
      log.write(`Google Photos ended: ${result.problem ?? result.summary.failure ?? 'done'}`)
      return result
    })
  }

  handle(channels.state, [], () => account.state())
  handle(channels.paste, [], async () => {
    const pasted = await account.paste(await clipboard.readText())
    changed()
    return pasted
  })
  async function takeFile(path: string): Promise<GoogleKeyFile> {
    const taken = await account.takeFile(path)
    changed()
    return taken
  }
  handle(channels.chooseKey, [], async (sender) => {
    const window = BrowserWindow.fromWebContents(sender)
    if (!window) return null
    const { filePaths } = await dialog.showOpenDialog(window, {
      properties: ['openFile', 'dontAddToRecent'],
      filters: [{ name: 'Google key file', extensions: ['json'] }],
    })
    return filePaths[0] ? takeFile(filePaths[0]) : null
  })
  handle(channels.dropKey, [isText(33_000)], (_sender, path) => takeFile(path))
  handle(channels.removeKey, [], async () => {
    const isRevoked = await account.removeKey(AbortSignal.timeout(timeToRevoke))
    changed()
    return isRevoked
  })
  handle(channels.signOut, [], async () => {
    const isRevoked = await account.signOut(AbortSignal.timeout(timeToRevoke))
    changed()
    return isRevoked
  })
  handle(channels.test, [], (sender) => run(sender, (signal) => adding.test(signal)))
  handle(channels.openPage, [isOneOf('key', 'api', 'access')], (_sender, page) =>
    shell.openExternal(pages[page]),
  )
  handle(channels.add, [isId], add)
  handle(channels.openAgain, [], async (sender) => {
    const address = running.get(sender.id)?.address
    if (address) await shell.openExternal(address)
  })
  handle(channels.cancel, [], (sender) => running.get(sender.id)?.controller.abort())
}
