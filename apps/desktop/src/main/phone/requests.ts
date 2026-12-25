import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { WebContents } from 'electron'
import { type Id, isId, isText, orNull } from '@photobook/core'
import { phoneChannels as channels, type PhoneState } from '../../shared/phone.ts'
import {
  type ImportProgress,
  type ImportSummary,
  nothingAdded,
  photoChannels,
} from '../../shared/photos.ts'
import type { Library } from '../books/library.ts'
import { merge } from '../google/adding.ts'
import type { Log } from '../log.ts'
import type { PhotoAdder } from '../photos/requests.ts'
import { handle } from '../requests.ts'
import { homeNetworks } from './networks.ts'
import { openPhonePage, type PhonePage, usualLimits } from './server.ts'

type Receiving = { renew: (address: string | null) => Promise<void>; close: () => void }

export function answerPhone(
  library: Library,
  photos: PhotoAdder,
  log: Log,
  unpackIn: string,
): void {
  const open = new Map<number, Receiving>()

  async function receive(sender: WebContents, bookId: Id): Promise<ImportSummary | null> {
    library.own(sender, bookId)
    if (open.has(sender.id)) throw new Error('This window is already waiting for a phone')
    const summary = nothingAdded()
    const closed = Promise.withResolvers<void>()
    let state: PhoneState = {
      link: null,
      problem: null,
      networks: [],
      address: null,
      isConnected: false,
      copied: 0,
      refused: 0,
    }
    let folder = ''
    let page: PhonePage | null = null
    let isOpen = true
    let run = 0
    let waiting: string[] = []
    let adding = Promise.resolve()

    const send = (channel: string, value: unknown) => {
      if (!sender.isDestroyed()) sender.send(channel, value)
    }
    function show(values: Partial<PhoneState>): void {
      state = { ...state, ...values }
      send(channels.changed, state)
    }
    function stop(problem: PhoneState['problem']): void {
      page?.close()
      page = null
      show({ link: null, problem })
    }
    function close(): void {
      isOpen = false
      page?.close()
      closed.resolve()
    }

    async function addWaiting(): Promise<void> {
      while (waiting.length) {
        const paths = waiting.splice(0)
        const added = await photos.add(sender, bookId, paths, {
          sourceKind: 'phone',
          onProgress: (progress: ImportProgress) => {
            if (!isOpen) send(photoChannels.progress, progress)
          },
        })
        const { lastPhotos, sentIds } = added
        send(photoChannels.added, lastPhotos)
        merge(summary, {
          ...added,
          sentIds: [...sentIds, ...lastPhotos.map(({ id }) => id)],
          lastPhotos: [],
        })
        await Promise.all(
          paths.map((path) =>
            rm(join(path, '..'), { recursive: true, force: true, maxRetries: 5 }),
          ),
        )
        if (added.failure || added.cancelled) {
          waiting = []
          stop('notSaved')
        }
      }
    }
    function add(path: string): void {
      if (!isOpen) return
      waiting.push(path)
      show({ copied: state.copied + 1 })
      adding = adding.then(addWaiting).catch((error: unknown) => {
        log.write('Photos from a phone were not added', error)
        summary.failure = 'failed'
        stop('notSaved')
      })
    }

    async function renew(address: string | null): Promise<void> {
      page?.close()
      page = null
      run += 1
      const current = run
      const networks = homeNetworks()
      const network = networks.find((each) => each.address === address) ?? networks[0]
      const shown = networks.map(({ name, address: at }) => ({ name, address: at }))
      show({ link: null, networks: shown, address: network?.address ?? null, isConnected: false })
      if (!network) {
        show({ problem: 'noNetwork' })
        return
      }
      const inside = await mkdtemp(join(folder, 'link-'))
      const opened = await openPhonePage({
        network,
        folder: inside,
        limits: usualLimits,
        onConnected: () => show({ isConnected: true }),
        onPhoto: add,
        onRefused: (name, reason) => {
          summary.skipped.push({ name, reason })
          show({ refused: state.refused + 1 })
        },
        onIdle: () => stop('idle'),
      }).catch((error: unknown) => {
        log.write('The phone page could not open', error)
        return null
      })
      if (!isOpen || current !== run) {
        opened?.close()
        return
      }
      page = opened
      show(opened ? { link: opened.link, problem: null } : { problem: 'blocked' })
    }

    open.set(sender.id, { renew, close })
    sender.once('destroyed', close)
    try {
      await mkdir(unpackIn, { recursive: true })
      folder = await mkdtemp(join(unpackIn, 'phone-'))
      await renew(null)
      await closed.promise
      await adding
      const { photoIds, skipped, failure } = summary
      return photoIds.length || skipped.length || failure ? summary : null
    } finally {
      close()
      open.delete(sender.id)
      if (!sender.isDestroyed()) sender.off('destroyed', close)
      if (folder) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
      log.write('Phone page closed')
    }
  }

  handle(channels.receive, [isId], receive)
  handle(channels.renew, [orNull(isText(100))], (sender, address) =>
    open.get(sender.id)?.renew(address),
  )
  handle(channels.close, [], (sender) => open.get(sender.id)?.close())
}
