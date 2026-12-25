import { basename, dirname } from 'node:path'
import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron'
import {
  createBook,
  type Guard,
  type Id,
  isChange,
  isId,
  isShape,
  isSpec,
  isText,
  isWhole,
  product,
} from '@photobook/core'
import {
  bookChannels as channels,
  type NewBook,
  type NotOpened,
  type OpenReply,
} from '../../shared/books.ts'
import { isLocal } from '../files.ts'
import { saveBeforeClosing } from './closing.ts'
import { freePath, nameOf } from './paths.ts'
import { photoReply } from './photo-reply.ts'
import { BookSession, createBookFile, openBook, type Settings } from './session.ts'

type Guards<A extends unknown[]> = { [K in keyof A]: Guard<A[K]> }

const { bookExtension } = product
const filters = [{ name: `${product.name} book`, extensions: [bookExtension.slice(1)] }]
const isTime = isWhole(0)
const isNewBook: Guard<NewBook> = isShape({
  spec: isSpec,
  title: isText(1000),
  author: isText(1000),
})

function handle<A extends unknown[]>(
  channel: string,
  guards: Guards<A>,
  work: (sender: WebContents, ...values: A) => unknown,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...values: unknown[]) => {
    if (!isLocal(event.senderFrame?.url ?? '')) throw new Error('Unknown sender')
    const fits =
      values.length === guards.length && guards.every((guard, index) => guard(values[index]))
    if (!fits) throw new Error(`${channel} was asked with the wrong values`)
    return work(event.sender, ...(values as A))
  })
}

async function askWhere(sender: WebContents, { path }: BookSession): Promise<string | undefined> {
  const window = BrowserWindow.fromWebContents(sender)
  if (!window) return undefined
  const { filePath } = await dialog.showSaveDialog(window, { defaultPath: path, filters })
  return !filePath || filePath.endsWith(bookExtension)
    ? filePath
    : freePath(dirname(filePath), basename(filePath))
}

export class Library {
  private readonly sessions = new Map<Id, { session: BookSession; owner: number }>()
  private readonly settings: () => Settings

  constructor(settings: () => Settings) {
    this.settings = settings
    this.answerRequests()
  }

  session(id: Id): BookSession | undefined {
    return this.sessions.get(id)?.session
  }

  async open(path: string, { id: owner }: WebContents): Promise<OpenReply> {
    const open = [...this.sessions.values()].find(({ session }) => session.isAt(path))
    if (open) return { opened: false, reason: 'alreadyOpen', sessionId: open.session.id }
    return this.keep(await openBook(path, this.settings()), owner)
  }

  photo(address: string): Response | undefined {
    return photoReply(address, (id) => this.session(id)?.photos)
  }

  watch(window: BrowserWindow): void {
    const { id: owner } = window.webContents
    const own = () => [...this.sessions].filter(([, entry]) => entry.owner === owner)
    saveBeforeClosing(window, () => own().length > 0)
    window.webContents.on('destroyed', () => {
      for (const [id] of own()) this.close(id)
    })
  }

  private keep(session: BookSession | NotOpened, owner: number): OpenReply {
    if (!(session instanceof BookSession)) return session
    this.sessions.set(session.id, { session, owner })
    const { id, path, book, viewing, hasLowSpace, crashedAt, recovered, lostPhotos } = session
    return {
      opened: true,
      sessionId: id,
      name: nameOf(path),
      book,
      viewing,
      lowSpace: hasLowSpace,
      crashedAt,
      recovered,
      lostPhotos,
    }
  }

  private close(id: Id): void {
    this.session(id)?.close()
    this.sessions.delete(id)
  }

  private answerRequests(): void {
    const own = (sender: WebContents, id: Id): BookSession => {
      const found = this.sessions.get(id)
      if (found?.owner !== sender.id) throw new Error('This book is not open here')
      return found.session
    }
    handle(channels.create, [isNewBook], async (sender, { spec, ...names }) =>
      this.keep(await createBookFile(createBook(spec, names), this.settings()), sender.id),
    )
    handle(channels.choose, [], async (sender) => {
      const window = BrowserWindow.fromWebContents(sender)
      const chosen =
        window &&
        (await dialog.showOpenDialog(window, {
          defaultPath: this.settings().booksFolder,
          filters,
          properties: ['openFile'],
        }))
      const path = chosen?.filePaths[0]
      return path ? this.open(path, sender) : null
    })
    handle(channels.save, [isId, isChange], (sender, id, change) => own(sender, id).save(change))
    handle(channels.saveElsewhere, [isId, isChange], async (sender, id, change) => {
      const session = own(sender, id)
      const path = await askWhere(sender, session)
      return path ? session.saveElsewhere(change, path) : null
    })
    handle(channels.saveCompleteCopy, [isId], async (sender, id) => {
      const session = own(sender, id)
      const path = await askWhere(sender, session)
      return path ? session.saveCompleteCopy(path) : null
    })
    handle(channels.backups, [isId], (sender, id) => own(sender, id).backups())
    handle(channels.backup, [isId, isTime], (sender, id, time) => own(sender, id).backup(time))
    handle(channels.restore, [isId, isTime], async (sender, id, time) =>
      this.keep(await own(sender, id).restore(time), sender.id),
    )
    handle(channels.compact, [isId], (sender, id) => own(sender, id).compact())
    handle(channels.close, [isId], (sender, id) => {
      own(sender, id)
      this.close(id)
    })
  }
}
