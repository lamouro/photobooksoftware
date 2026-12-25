import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Book, Id } from '@photobook/core'
import type { Backup } from '../../shared/books.ts'
import { readBook, type Upgrade } from './upgrades.ts'

const day = 24 * 60 * 60 * 1000
const mostBytes = 64 * 1024 * 1024
export const latestTime = 8_640_000_000_000_000
const extension = '.backup'

export const pack = (format: number, book: unknown): Uint8Array =>
  gzipSync(JSON.stringify({ format, book }))

export function unpack(data: Uint8Array, upgrades: Upgrade[]): Book {
  const text = gunzipSync(data, { maxOutputLength: mostBytes }).toString()
  return readBook(JSON.parse(text) as { format: number; book: unknown }, upgrades)
}

export const timeAfter = (time: number, now = 0): string =>
  new Date(Math.min(latestTime, Math.max(now, time + 1))).toISOString()

export const newestFirst = (a: Backup, b: Backup): number =>
  b.changedAt - a.changedAt || b.takenAt - a.takenAt

export function outdated(backups: Backup[], now: number): Backup[] {
  const older = backups.toSorted(newestFirst).slice(10)
  const days = new Set<string>()
  return older.filter(({ takenAt }) => {
    const date = new Date(takenAt).toDateString()
    const isKept = now - takenAt < 14 * day && !days.has(date)
    days.add(date)
    return !isKept
  })
}

function writeWhole(path: string, data: string | Uint8Array): void {
  writeFileSync(`${path}.partial`, data, { flush: true })
  renameSync(`${path}.partial`, path)
}

export class BackupFolder {
  private readonly root: string

  constructor(root: string) {
    this.root = root
  }

  private folder(bookId: Id): string {
    return join(this.root, createHash('sha256').update(bookId).digest('hex').slice(0, 32))
  }

  claim(bookId: Id, path: string): void {
    const former = this.bookAt(path)
    if (former === bookId) return
    if (former) this.setPath(former, '')
    this.setPath(bookId, path)
  }

  private setPath(bookId: Id, path: string): void {
    mkdirSync(this.folder(bookId), { recursive: true })
    writeWhole(join(this.folder(bookId), 'book.json'), JSON.stringify({ bookId, path }))
  }

  private source(folder: string): { bookId: Id; path: string } | undefined {
    try {
      return JSON.parse(readFileSync(join(folder, 'book.json'), 'utf8')) as {
        bookId: Id
        path: string
      }
    } catch {
      return undefined
    }
  }

  pathOf(bookId: Id): string | undefined {
    return this.source(this.folder(bookId))?.path
  }

  bookAt(path: string): Id | undefined {
    if (!existsSync(this.root)) return undefined
    return readdirSync(this.root)
      .map((name) => this.source(join(this.root, name)))
      .find((source) => source?.path === path)?.bookId
  }

  private file(bookId: Id, { takenAt, changedAt, pages }: Backup): string {
    return join(this.folder(bookId), `${takenAt}-${changedAt}-${pages}${extension}`)
  }

  list(bookId: Id): Backup[] {
    if (!existsSync(this.folder(bookId))) return []
    return readdirSync(this.folder(bookId)).flatMap((name) => {
      const [, takenAt, changedAt, pages] = /^(\d+)-(\d+)-(\d+)\.backup$/.exec(name) ?? []
      return takenAt
        ? [{ takenAt: Number(takenAt), changedAt: Number(changedAt), pages: Number(pages) }]
        : []
    })
  }

  read(bookId: Id, backup: Backup): Uint8Array {
    return readFileSync(this.file(bookId, backup))
  }

  put(bookId: Id, backup: Backup, data: Uint8Array, now: number): void {
    writeWhole(this.file(bookId, backup), data)
    const others = this.list(bookId).filter(({ takenAt }) => takenAt !== backup.takenAt)
    const same = others.filter(({ changedAt }) => changedAt === backup.changedAt)
    for (const old of [...same, ...outdated(this.list(bookId), now)]) {
      rmSync(this.file(bookId, old), { force: true })
    }
  }
}
