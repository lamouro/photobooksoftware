import { basename, dirname } from 'node:path'
import { setTimeout } from 'node:timers/promises'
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
  type OpenedBook,
  type OpenReply,
} from '../../shared/books.ts'
import { handle } from '../requests.ts'
import { saveBeforeClosing } from './closing.ts'
import { freePath, nameOf } from './paths.ts'
import { photoReply } from './photo-reply.ts'
import { BookSession, createBookFile, openBook, type Settings } from './session.ts'

const { bookExtension } = product
const filters = [{ name: `${product.name} book`, extensions: [bookExtension.slice(1)] }]
const patience = 10_000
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

export async function askForBook(
  sender: WebContents,
  defaultPath: string,
): Promise<string | undefined> {
  const window = BrowserWindow.fromWebContents(sender)
  if (!window) return undefined
  const { filePaths } = await dialog.showOpenDialog(window, {
    defaultPath,
    filters,
    properties: ['openFile'],
  })
  return filePaths[0]
}

function describe(session: BookSession): OpenedBook {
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

export class Library {
  onClosed: (session: BookSession) => void = () => {}
  onMoved: (session: BookSession) => void = () => {}
  private readonly sessions = new Map<Id, { session: BookSession; owner: number; uses: number }>()
  private readonly settings: () => Settings
  private opening: Promise<unknown> = Promise.resolve()

  constructor(settings: () => Settings) {
    this.settings = settings
    this.answerRequests()
  }

  session(id: Id): BookSession | undefined {
    return this.sessions.get(id)?.session
  }

  sessionAt(path: string): BookSession | undefined {
    return [...this.sessions.values()].find(({ session }) => session.isAt(path))?.session
  }

  own({ id: owner }: WebContents, id: Id): BookSession {
    const found = this.sessions.get(id)
    if (found?.owner !== owner) throw new Error('This book is not open here')
    return found.session
  }

  shownIn({ id: owner }: WebContents): OpenedBook | null {
    const found = [...this.sessions.values()].find((entry) => entry.owner === owner)
    return found ? describe(found.session) : null
  }

  async using<T>(id: Id, work: (session: BookSession) => Promise<T> | T): Promise<T> {
    const found = this.sessions.get(id)
    if (!found) throw new Error('This book is not open')
    found.uses += 1
    try {
      return await work(found.session)
    } finally {
      found.uses -= 1
      if (!found.owner && !found.uses) this.close(id)
    }
  }

  whenClosed(path: string, work: () => void): Promise<void> {
    const done = this.opening.then(() => {
      if (!this.sessionAt(path)) work()
    })
    this.opening = done.catch(() => {})
    return done
  }

  move(id: Id, { id: owner }: WebContents): void {
    const found = this.sessions.get(id)
    if (found) found.owner = owner
  }

  open(path: string, owner?: WebContents): Promise<OpenReply> {
    const work = async (): Promise<OpenReply> => {
      const session = this.sessionAt(path)
      const found = session && this.sessions.get(session.id)
      if (found && owner && !found.owner) {
        found.owner = owner.id
        return describe(session)
      }
      if (session) return { opened: false, reason: 'alreadyOpen', sessionId: session.id }
      return this.keep(await openBook(path, this.settings()), owner)
    }
    const reply = this.opening.then(work)
    this.opening = reply.catch(() => {})
    return reply
  }

  photo(address: string): Response | undefined {
    return photoReply(address, (id) => this.session(id)?.photos)
  }

  watch(window: BrowserWindow): void {
    const { id: owner } = window.webContents
    const own = () => [...this.sessions].filter(([, entry]) => entry.owner === owner)
    saveBeforeClosing(
      window,
      () => own().length > 0,
      () =>
        Promise.race([
          Promise.all(own().map(([, { session }]) => session.storeOriginals())),
          setTimeout(patience),
        ]),
    )
    window.webContents.on('destroyed', () => {
      for (const [id] of own()) this.release(id)
    })
  }

  private keep(session: BookSession | NotOpened, owner?: WebContents): OpenReply {
    if (!(session instanceof BookSession)) return session
    this.sessions.set(session.id, { session, owner: owner?.id ?? 0, uses: 0 })
    return describe(session)
  }

  private release(id: Id): void {
    const found = this.sessions.get(id)
    if (found?.uses) found.owner = 0
    else this.close(id)
  }

  closeAll(): void {
    for (const id of this.sessions.keys()) this.close(id)
  }

  private close(id: Id): void {
    const session = this.session(id)
    this.sessions.delete(id)
    session?.close()
    if (session) this.onClosed(session)
  }

  private answerRequests(): void {
    const found = (id: Id): BookSession => {
      const session = this.session(id)
      if (!session) throw new Error('This book is not open')
      return session
    }
    handle(channels.create, [isNewBook], async (sender, { spec, ...names }) =>
      this.keep(await createBookFile(createBook(spec, names), this.settings()), sender),
    )
    handle(channels.choose, [], async (sender) => {
      const path = await askForBook(sender, this.settings().booksFolder)
      return path ? this.open(path, sender) : null
    })
    handle(channels.save, [isId, isChange], (sender, id, change) => {
      const session = this.own(sender, id)
      return session.save(session.withoutStrangePaths(change))
    })
    handle(channels.saveElsewhere, [isId, isChange], async (sender, id, change) => {
      const session = this.own(sender, id)
      const path = await askWhere(sender, session)
      if (!path) return null
      return this.using(id, async () => {
        const reply = await session.saveElsewhere(session.withoutStrangePaths(change), path)
        if (reply.saved) this.onMoved(session)
        return reply
      })
    })
    handle(channels.findAgain, [isId, isChange], async (sender, id, change) => {
      const session = this.own(sender, id)
      const path = await askForBook(sender, this.settings().booksFolder)
      if (!path) return null
      const reply = session.findAgain(session.withoutStrangePaths(change), path)
      if (reply.saved) this.onMoved(session)
      return reply
    })
    handle(channels.saveCompleteCopy, [isId], async (sender, id) => {
      const session = this.own(sender, id)
      const path = await askWhere(sender, session)
      return path ? this.using(id, () => session.saveCompleteCopy(path)) : null
    })
    handle(channels.copyWith, [isId, isChange, isText(400)], async (sender, id, change, name) => {
      const session = this.own(sender, id)
      const copy = () => session.copyWith(session.withoutStrangePaths(change), name)
      return this.keep(await this.using(id, copy), sender)
    })
    handle(channels.backups, [isId], (_sender, id) => found(id).backups())
    handle(channels.backup, [isId, isTime], (_sender, id, time) => found(id).backup(time))
    handle(channels.restore, [isId, isTime], async (sender, id, time) =>
      this.keep(await this.using(id, (session) => session.restore(time)), sender),
    )
    handle(channels.compact, [isId], (sender, id) => this.own(sender, id).compact())
    handle(channels.close, [isId], (sender, id) => {
      this.own(sender, id)
      this.release(id)
    })
  }
}
