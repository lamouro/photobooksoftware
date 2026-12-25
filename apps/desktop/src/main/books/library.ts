import { basename, dirname } from 'node:path'
import { BrowserWindow, dialog, type WebContents } from 'electron'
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
import { handle } from '../requests.ts'
import { saveBeforeClosing } from './closing.ts'
import { freePath, nameOf } from './paths.ts'
import { photoReply } from './photo-reply.ts'
import { BookSession, createBookFile, openBook, type Settings } from './session.ts'

const { bookExtension } = product
const filters = [{ name: `${product.name} book`, extensions: [bookExtension.slice(1)] }]
const isTime = isWhole(0)
const isNewBook: Guard<NewBook> = isShape({
  spec: isSpec,
  title: isText(1000),
  author: isText(1000),
})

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

  own({ id: owner }: WebContents, id: Id): BookSession {
    const found = this.sessions.get(id)
    if (found?.owner !== owner) throw new Error('This book is not open here')
    return found.session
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
    handle(channels.save, [isId, isChange], (sender, id, change) =>
      this.own(sender, id).save(change),
    )
    handle(channels.saveElsewhere, [isId, isChange], async (sender, id, change) => {
      const session = this.own(sender, id)
      const path = await askWhere(sender, session)
      return path ? session.saveElsewhere(change, path) : null
    })
    handle(channels.saveCompleteCopy, [isId], async (sender, id) => {
      const session = this.own(sender, id)
      const path = await askWhere(sender, session)
      return path ? session.saveCompleteCopy(path) : null
    })
    handle(channels.backups, [isId], (sender, id) => this.own(sender, id).backups())
    handle(channels.backup, [isId, isTime], (sender, id, time) => this.own(sender, id).backup(time))
    handle(channels.restore, [isId, isTime], async (sender, id, time) =>
      this.keep(await this.own(sender, id).restore(time), sender.id),
    )
    handle(channels.compact, [isId], (sender, id) => this.own(sender, id).compact())
    handle(channels.close, [isId], (sender, id) => {
      this.own(sender, id)
      this.close(id)
    })
  }
}
