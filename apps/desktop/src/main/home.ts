import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { shell, type WebContents } from 'electron'
import { difference, type Id, isId, isText, orNull, product } from '@photobook/core'
import type { OpenReply } from '../shared/books.ts'
import { type ChangedBook, homeChannels as channels, type HomeState } from '../shared/home.ts'
import { askForBook, type Library } from './books/library.ts'
import { fileNameFor, freePath, nameOf } from './books/paths.ts'
import { type BookSession } from './books/session.ts'
import { failureOf } from './books/sqlite.ts'
import type { RecentBooks } from './recent.ts'
import { handle } from './requests.ts'
import type { Windows } from './windows.ts'

const sample = join(import.meta.dirname, '../sample.pbook')

export function answerHome(
  library: Library,
  recent: RecentBooks,
  windows: Windows,
  booksFolder: () => string,
): void {
  const pathOf = (id: Id): string => {
    const path = recent.path(id)
    if (!path) throw new Error('This book is not on the list')
    return path
  }

  async function withBook(
    path: string,
    work: (session: BookSession) => Promise<ChangedBook> | ChangedBook,
  ): Promise<ChangedBook> {
    const reply = await library.open(path)
    if (!reply.opened) {
      return reply.reason === 'alreadyOpen' || reply.reason === 'missing'
        ? ({ alreadyOpen: 'open', missing: 'missing' } as const)[reply.reason]
        : 'failed'
    }
    return library.using(reply.sessionId, (session) => (session.viewing ? 'failed' : work(session)))
  }

  const retitle = (path: string, title: string, isNew = false) =>
    withBook(path, (session) => {
      const reply = session.save(difference(session.book, { ...session.book, title }))
      if (isNew) recent.put(path, session.book, Date.now())
      if (reply.saved) return 'done'
      return reply.reason === 'full' ? 'full' : 'failed'
    })

  async function rename(id: Id, title: string): Promise<ChangedBook> {
    const path = pathOf(id)
    const result = await retitle(path, title)
    if (result !== 'done' || fileNameFor(title) === nameOf(path)) return result
    try {
      await library.whenClosed(path, () => {
        const target = freePath(dirname(path), fileNameFor(title))
        renameSync(path, target)
        recent.move(path, target)
      })
    } catch {
      return 'failed'
    }
    return 'done'
  }

  async function duplicate(id: Id): Promise<ChangedBook> {
    const path = pathOf(id)
    const target = freePath(dirname(path), `${nameOf(path)} copy`)
    let title = ''
    let isWhole = true
    const copy = async (session: BookSession): Promise<ChangedBook> => {
      title = `${session.book.title} copy`
      const reply = await session.saveCompleteCopy(target)
      isWhole = !reply.lostPhotos?.length
      if (reply.saved) return 'done'
      return reply.reason === 'full' ? 'full' : 'failed'
    }
    const open = library.sessionAt(path)
    const result = await (open ? library.using(open.id, copy) : withBook(path, copy))
    if (result !== 'done') return result
    const named = await retitle(target, title, true)
    recent.copyCover(path, target)
    return named === 'done' && !isWhole ? 'incomplete' : named
  }

  async function openSample(sender: WebContents): Promise<OpenReply> {
    const path = join(booksFolder(), `A year outside${product.bookExtension}`)
    if (!existsSync(path)) {
      const copy = `${path}.part`
      try {
        mkdirSync(booksFolder(), { recursive: true })
        copyFileSync(sample, copy)
        renameSync(copy, path)
      } catch (error) {
        rmSync(copy, { force: true })
        return { opened: false, reason: failureOf(error) === 'full' ? 'full' : 'cannotOpen' }
      }
    }
    return library.open(path, sender)
  }

  const changing =
    <A extends unknown[]>(work: (...values: A) => Promise<ChangedBook>) =>
    async (_sender: unknown, ...values: A): Promise<ChangedBook> => {
      try {
        return await work(...values)
      } catch (error) {
        return failureOf(error) === 'full' ? 'full' : 'failed'
      } finally {
        windows.homeChanged()
      }
    }

  handle(channels.state, [], async (): Promise<HomeState> => ({
    books: await recent.list(),
    problem: windows.takeProblem(),
  }))
  handle(channels.open, [isId], (sender, id) => library.open(pathOf(id), sender))
  handle(channels.rename, [isId, isText(1000)], changing(rename))
  handle(channels.sample, [], (sender) => openSample(sender))
  handle(channels.showHelp, [orNull(isText(40))], (_sender, page) => windows.showHelp(page))
  handle(channels.duplicate, [isId], changing(duplicate))
  handle(channels.showInFolder, [isId], (_sender, id) => shell.showItemInFolder(pathOf(id)))
  handle(channels.remove, [isId], (_sender, id) => {
    recent.remove(id)
    windows.homeChanged()
  })
  handle(channels.find, [isId], async (sender, id) => {
    const old = pathOf(id)
    const path = await askForBook(sender, dirname(old))
    if (!path) return null
    const reply = await library.open(path, sender)
    if (reply.opened || reply.reason === 'alreadyOpen') recent.move(old, path)
    return reply
  })
}
