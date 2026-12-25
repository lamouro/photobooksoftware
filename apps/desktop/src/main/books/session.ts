import { randomUUID } from 'node:crypto'
import { existsSync, realpathSync, statfsSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import {
  applyChange,
  type Book,
  bookProblem,
  type Change,
  type Id,
  newId,
  type Photo,
  type SaveReply,
} from '@photobook/core'
import type { Backup, MovedReply, NotOpened, OpenedBook, Viewing } from '../../shared/books.ts'
import { BackupFolder, newestFirst, outdated, pack, timeAfter, unpack } from './backups.ts'
import { BookFile, NewerBook, NotABook, photosNeeded } from './book-file.ts'
import { copyStored, readSource, storeOriginal, type Watched, writeCopy } from './copy.ts'
import { type Lock, takeLock } from './lock.ts'
import { fileNameFor, freePath, nameOf } from './paths.ts'
import type { PhotoKey, PhotoStore } from './photo-store.ts'
import { attempt, cannotRead, ChangedElsewhere, failureOf } from './sqlite.ts'
import { readBook, type Upgrade, upgrades as currentUpgrades } from './upgrades.ts'

export type Settings = {
  booksFolder: string
  backupsFolder: string
  version: string
  now?: () => number
  upgrades?: Upgrade[]
  knowsPlace?: (path: string) => boolean
}

type Shelf = Required<Settings> & { format: number; backups: BackupFolder }
type Attached = {
  path: string
  file: BookFile
  lock: Lock | undefined
  viewing: Viewing | null
  stored: { format: number; book: unknown }
  book: Book
}
type Recovered = OpenedBook['recovered']

const backupEvery = 10 * 60 * 1000
const unusedKeptFor = 30 * 24 * 60 * 60 * 1000
const lowSpace = 500 * 1000 * 1000

const shelfOf = (settings: Settings): Shelf => {
  const { now = Date.now, upgrades = currentUpgrades, knowsPlace = () => false } = settings
  const backups = new BackupFolder(settings.backupsFolder)
  return { ...settings, now, upgrades, knowsPlace, format: upgrades.length + 1, backups }
}

function attach(given: string, shelf: Shelf): Attached {
  const path = realpathSync.native(given)
  const taken = takeLock(path)
  const lock = typeof taken === 'string' ? undefined : taken
  let file: BookFile | undefined
  try {
    file = BookFile.open(path, !lock, shelf.format)
    const stored = file.read()
    const book = readBook(stored, shelf.upgrades)
    if (typeof taken === 'string') return { path, file, lock, viewing: taken, stored, book }
    if (file.canWrite()) return { path, file, lock, viewing: null, stored, book }
    taken.release()
    return { path, file, lock: undefined, viewing: 'cannotWrite', stored, book }
  } catch (error) {
    file?.close()
    lock?.release()
    throw error
  }
}

function isBookAt(path: string, bookId: Id): boolean {
  if (!existsSync(path)) return false
  const file = attempt(() => BookFile.open(path, true))
  const found = attempt(() => file?.meta('id'))
  file?.close()
  return found === bookId
}

export class BookSession {
  readonly id: Id = randomUUID()
  readonly crashedAt: string | null
  recovered: Recovered = null
  lostPhotos: string[] = []
  tidying: Promise<unknown> = Promise.resolve()
  checking: Promise<void> = Promise.resolve()
  private readonly shelf: Shelf
  private attached: Attached
  private isBroken = false
  private isClosed = false
  private backedUpAt = 0
  private storing: Promise<void> = Promise.resolve()
  private notFound = new Set<string>()
  private readonly paths = new Set<string>()

  constructor(attached: Attached, shelf: Shelf) {
    this.attached = attached
    this.shelf = shelf
    this.allowPaths(Object.values(attached.book.photos))
    this.crashedAt = attached.lock?.leftBehind ? attached.book.changedAt : null
    this.prepare()
    if (!this.viewing) this.checking = this.checkOriginals()
  }

  get path(): string {
    return this.attached.path
  }

  isAt(path: string): boolean {
    return attempt(() => realpathSync.native(path)) === this.path
  }

  get book(): Book {
    return this.attached.book
  }

  get viewing(): Viewing | null {
    return this.attached.viewing
  }

  get photos(): PhotoStore {
    return this.attached.file.photos
  }

  get hasLowSpace(): boolean {
    const { bavail, bsize } = attempt(() => statfsSync(dirname(this.path))) ?? {}
    return bavail !== undefined && bsize !== undefined && bavail * bsize < lowSpace
  }

  allowPaths(photos: Partial<Photo>[]): void {
    for (const { sourcePath } of photos) if (sourcePath) this.paths.add(sourcePath)
  }

  withoutStrangePaths(change: Change): Change {
    const photos = Object.entries(change.photos).map(([id, photo]) => [
      id,
      photo?.sourcePath && !this.paths.has(photo.sourcePath)
        ? { ...photo, sourcePath: null }
        : photo,
    ])
    return { ...change, photos: Object.fromEntries(photos) as Change['photos'] }
  }

  get knowsPlace(): Shelf['knowsPlace'] {
    return this.shelf.knowsPlace
  }

  private prepare(): void {
    if (this.viewing) return
    this.upgrade()
    const { file, path } = this.attached
    const { backups, now } = this.shelf
    const owner = backups.pathOf(this.book.id)
    if (owner && owner !== path && isBookAt(owner, this.book.id)) {
      this.attached.book = { ...this.book, id: newId() }
      file.setId(this.book.id)
    }
    attempt(() => backups.claim(this.book.id, path))
    attempt(() => file.trackAllPhotos(this.book, now()))
    this.backUp()
    this.tidying = this.deleteUnused(now() - unusedKeptFor).catch(() => 0)
    void this.storeOriginals(true)
  }

  private upgrade(): void {
    const { file, stored, book } = this.attached
    const { format, version, now } = this.shelf
    if (stored.format === format) return
    const upgraded = { ...book, changedAt: timeAfter(Date.parse(book.changedAt), now()) }
    const backup = this.describe(book, now() - 1)
    const data = pack(stored.format, stored.book)
    file.database.transaction(() => {
      file.putBackup(backup, data)
      file.replace(upgraded, format, version)
    })
    this.attached.book = upgraded
  }

  private describe({ changedAt, pages }: Book, takenAt: number): Backup {
    return { takenAt, changedAt: Date.parse(changedAt), pages: pages.length }
  }

  private backUp(): void {
    const { file } = this.attached
    const { backups, format } = this.shelf
    const now = this.shelf.now()
    const backup = this.describe(this.book, now)
    const data = pack(format, this.book)
    attempt(() =>
      file.database.transaction(() => {
        file.putBackup(backup, data)
        for (const old of outdated(file.backups(), now)) file.deleteBackup(old)
      }),
    )
    attempt(() => backups.put(this.book.id, backup, data, now))
    this.backedUpAt = now
  }

  private async deleteUnused(before: number): Promise<number> {
    let kept = 0
    const isNeeded = ({ fingerprint, kind }: PhotoKey) =>
      photosNeeded(this.book).has(`${fingerprint}/${kind}`)
    for (const key of this.photos.unusedSince(before)) {
      const photo = Object.values(this.book.photos).find(
        ({ fingerprint }) => fingerprint === key.fingerprint,
      )
      const isOnlyCopy =
        key.kind === 'original' && photo && !(await readSource(photo, this.knowsPlace))
      if (this.isClosed) return kept
      if (isOnlyCopy) kept += 1
      else if (!isNeeded(key)) this.photos.forget(key)
      await setImmediate()
    }
    return kept
  }

  private async checkOriginals(): Promise<void> {
    for (const { fingerprint, kind } of photosNeeded(this.book).values()) {
      if (kind !== 'original') continue
      await setImmediate()
      if (this.isClosed) return
      attempt(() => this.photos.read(fingerprint, kind))
    }
  }

  private changed(change: Change): Book {
    const next = applyChange(this.book, change)
    const problem = bookProblem(next)
    if (problem) throw new Error(problem)
    return { ...next, changedAt: timeAfter(Date.parse(this.book.changedAt), this.shelf.now()) }
  }

  save(change: Change): SaveReply {
    if (this.viewing) return { saved: false, reason: 'viewing' }
    const next = this.changed(change)
    try {
      if (this.isBroken) this.reattach()
      this.attached.file.save(this.book, next)
    } catch (error) {
      const reason = existsSync(this.path) ? failureOf(error) : 'moved'
      this.isBroken = reason !== 'full'
      return { saved: false, reason }
    }
    this.attached.book = next
    void this.storeOriginals()
    if (Math.abs(this.shelf.now() - this.backedUpAt) >= backupEvery) this.backUp()
    return { saved: true, lowSpace: this.hasLowSpace }
  }

  private reattach(): void {
    const { path, book, lock, file } = this.attached
    statSync(path)
    const reopened = BookFile.open(path, false)
    file.close()
    this.attached.file = reopened
    if (reopened.meta('id') !== book.id || reopened.meta('changedAt') !== book.changedAt) {
      throw new ChangedElsewhere()
    }
    lock?.release()
    const taken = takeLock(path)
    if (typeof taken === 'string') throw new Error(`The book is locked: ${taken}`)
    this.attached.lock = taken
    this.isBroken = false
    this.checking = this.checkOriginals()
  }

  findAgain(change: Change, path: string): SaveReply {
    const { path: before } = this.attached
    if (!isBookAt(path, this.book.id)) return { saved: false, reason: 'moved' }
    this.attached.path = realpathSync.native(path)
    const reply = this.save(change)
    if (reply.saved) attempt(() => this.shelf.backups.claim(this.book.id, this.path))
    else this.attached.path = before
    return reply
  }

  async saveElsewhere(change: Change, path: string): Promise<MovedReply> {
    const next = this.changed(change)
    const { stored } = this.photos
    const before = stored.length
    try {
      const lostPhotos = await writeCopy(this.attached.file, next, path, this.shelf)
      const attached = attach(path, this.shelf)
      try {
        copyStored(this.attached.file, attached.file, stored.slice(before))
      } catch (error) {
        attached.file.close()
        attached.lock?.release()
        throw error
      }
      this.detach()
      this.attached = attached
      this.isBroken = false
      this.prepare()
      return { saved: true, lowSpace: this.hasLowSpace, name: nameOf(path), lostPhotos }
    } catch (error) {
      return { saved: false, reason: failureOf(error) }
    }
  }

  async saveCompleteCopy(path: string, watched?: Watched): Promise<MovedReply> {
    try {
      const { file } = this.attached
      const lostPhotos = await writeCopy(file, this.book, path, this.shelf, watched)
      return { saved: true, lowSpace: this.hasLowSpace, name: nameOf(path), lostPhotos }
    } catch (error) {
      return { saved: false, reason: failureOf(error) }
    }
  }

  backups(): Backup[] {
    return this.attached.file.backups()
  }

  backup(takenAt: number): Book | null {
    const data = this.attached.file.backup(takenAt)
    return data ? (attempt(() => unpack(data, this.shelf.upgrades)) ?? null) : null
  }

  async restore(takenAt: number): Promise<BookSession | NotOpened> {
    const book = this.backup(takenAt)
    if (!book) return { opened: false, reason: 'damaged' }
    const time = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' })
      .format(takenAt)
      .replace(':', '.')
    return openCopy(this.attached.file, book, this.path, `backup ${time}`, this.shelf)
  }

  async copyWith(change: Change, name: string): Promise<BookSession | NotOpened> {
    const book = this.changed(change)
    const { file } = this.attached
    try {
      const path = freePath(dirname(this.path), fileNameFor(name))
      const lostPhotos = await writeCopy(file, book, path, this.shelf)
      return Object.assign(new BookSession(attach(path, this.shelf), this.shelf), { lostPhotos })
    } catch (error) {
      return { opened: false, reason: failureOf(error) === 'full' ? 'full' : 'cannotOpen' }
    }
  }

  originalsMissing(): Photo[] {
    const needed = photosNeeded(this.book)
    return Object.values(this.book.photos).filter(
      ({ fingerprint }) =>
        needed.has(`${fingerprint}/original`) && !this.photos.has(fingerprint, 'original'),
    )
  }

  async storeOriginal(photoId: Id): Promise<boolean> {
    const photo = this.book.photos[photoId]
    return photo ? storeOriginal(() => this.photos, photo, this.knowsPlace) : false
  }

  storeOriginals(tryAgain = false): Promise<void> {
    if (tryAgain) this.notFound.clear()
    this.storing = this.storing.then(async () => {
      if (this.isClosed || this.viewing) return
      for (const { id, fingerprint } of attempt(() => this.originalsMissing()) ?? []) {
        if (this.notFound.has(fingerprint)) continue
        const stored = await this.storeOriginal(id).catch(() => false)
        if (this.isClosed) return
        if (!stored) this.notFound.add(fingerprint)
      }
    })
    return this.storing
  }

  async compact(): Promise<{ freed: number; kept: number }> {
    if (this.viewing) return { freed: 0, kept: 0 }
    await this.tidying
    const { size } = statSync(this.path)
    const now = this.shelf.now()
    this.attached.file.trackAllPhotos(this.book, now)
    const kept = await this.deleteUnused(now)
    attempt(() => this.attached.file.database.raw.exec('VACUUM'))
    return { freed: Math.max(0, size - statSync(this.path).size), kept }
  }

  private detach(): void {
    this.attached.file.close()
    this.attached.lock?.release()
  }

  close(): void {
    this.isClosed = true
    this.detach()
  }
}

async function openCopy(
  source: BookFile | undefined,
  book: Book,
  path: string,
  label: string,
  shelf: Shelf,
): Promise<BookSession | NotOpened> {
  let reason: 'full' | 'cannotOpen' = 'cannotOpen'
  for (const folder of new Set([dirname(path), shelf.booksFolder])) {
    try {
      const target = freePath(folder, `${nameOf(path)} (${label})`)
      const lostPhotos = await writeCopy(source, book, target, shelf)
      return Object.assign(new BookSession(attach(target, shelf), shelf), { lostPhotos })
    } catch (error) {
      if (failureOf(error) === 'full') reason = 'full'
    }
  }
  return { opened: false, reason }
}

async function recover(
  given: string,
  shelf: Shelf,
  reason: 'notABook' | 'damaged',
): Promise<BookSession | NotOpened> {
  const path = realpathSync.native(given)
  const source = attempt(() => BookFile.open(path, true))
  const { backups, upgrades } = shelf
  const search = () => {
    const storedId = attempt(() => source?.meta('id'))
    const bookId = typeof storedId === 'string' ? storedId : backups.bookAt(path)
    const candidates = [
      ...(attempt(() => source?.backups()) ?? []).map((backup) => ({
        ...backup,
        read: () => source?.backup(backup.takenAt),
      })),
      ...(bookId ? backups.list(bookId) : []).map((backup) => ({
        ...backup,
        read: () => bookId && backups.read(bookId, backup),
      })),
    ].toSorted(newestFirst)
    for (const { takenAt, read } of candidates) {
      const book = attempt(() => {
        const data = read()
        return data ? unpack(data, upgrades) : undefined
      })
      if (book) return { book, takenAt }
    }
    return undefined
  }

  try {
    const found = source ? source.database.snapshot(search) : search()
    if (!found) return { opened: false, reason }
    const opened = await openCopy(source, found.book, path, 'recovered', shelf)
    if (opened instanceof BookSession) {
      opened.recovered = { damagedName: nameOf(path), backupAt: found.takenAt }
    }
    return opened
  } finally {
    source?.close()
  }
}

export async function openBook(path: string, settings: Settings): Promise<BookSession | NotOpened> {
  const shelf = shelfOf(settings)
  if (!existsSync(path)) return { opened: false, reason: 'missing' }
  let attached: Attached
  try {
    attached = attach(path, shelf)
  } catch (error) {
    if (error instanceof NewerBook) {
      return { opened: false, reason: 'newer', version: error.version }
    }
    if (cannotRead(error)) return { opened: false, reason: 'cannotOpen' }
    return recover(path, shelf, error instanceof NotABook ? 'notABook' : 'damaged')
  }
  try {
    return new BookSession(attached, shelf)
  } catch (error) {
    attached.file.close()
    attached.lock?.release()
    return { opened: false, reason: failureOf(error) === 'full' ? 'full' : 'cannotOpen' }
  }
}

export async function createBookFile(
  book: Book,
  settings: Settings,
): Promise<BookSession | NotOpened> {
  try {
    const path = freePath(settings.booksFolder, fileNameFor(book.title))
    await writeCopy(undefined, book, path, shelfOf(settings))
    return await openBook(path, settings)
  } catch (error) {
    return { opened: false, reason: failureOf(error) === 'full' ? 'full' : 'cannotOpen' }
  }
}
