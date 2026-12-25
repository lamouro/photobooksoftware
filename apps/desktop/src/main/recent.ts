import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { type Book, type Id, isShape, isText, isWhole } from '@photobook/core'
import type { RecentBook } from '../shared/home.ts'
import { origin } from './files.ts'
import { readJson, writeJson } from './json-file.ts'

type Entry = Pick<RecentBook, 'title' | 'size' | 'pages' | 'openedAt'> & { path: string }

const most = 24
const isEntry = isShape({
  path: isText(40_000),
  title: isText(1000),
  size: isText(10),
  pages: isWhole(0),
  openedAt: isWhole(0),
})

const idOf = (path: string): Id => createHash('sha256').update(path).digest('hex').slice(0, 32)

export class RecentBooks {
  private readonly file: string
  private readonly covers: string
  private entries: Entry[]

  constructor(folder: string) {
    this.file = join(folder, 'recent-books.json')
    this.covers = join(folder, 'Covers')
    const stored = readJson(this.file)
    this.entries = Array.isArray(stored) ? (stored.filter(isEntry) as Entry[]) : []
  }

  private keep(entries: Entry[]): void {
    const kept = new Set(entries.map(({ path }) => path))
    for (const { path } of this.entries) if (!kept.has(path)) this.putCover(path, null)
    this.entries = entries
    writeJson(this.file, entries)
  }

  path(id: Id): string | undefined {
    return this.entries.find(({ path }) => idOf(path) === id)?.path
  }

  put(path: string, { title, spec, pages }: Book, openedAt: number): void {
    const entry: Entry = {
      path,
      title,
      size: spec.size,
      pages: pages.length,
      openedAt,
    }
    const others = this.entries.filter((other) => other.path !== path)
    this.keep([entry, ...others].toSorted((a, b) => b.openedAt - a.openedAt).slice(0, most))
  }

  update(path: string, book: Book): void {
    const known = this.entries.find((entry) => entry.path === path)
    if (known) this.put(path, book, known.openedAt)
  }

  move(from: string, to: string): void {
    if (from === to) return
    const moved = this.entries.find(({ path }) => path === from)
    if (!moved) return
    const [cover, target] = [from, to].map((path) => this.coverFile(idOf(path)))
    if (cover && target && existsSync(cover)) renameSync(cover, target)
    this.keep(
      this.entries
        .filter(({ path }) => path !== to)
        .map((entry) => (entry === moved ? { ...entry, path: to } : entry)),
    )
  }

  copyCover(from: string, to: string): void {
    const cover = this.coverFile(idOf(from))
    if (cover && existsSync(cover)) this.putCover(to, readFileSync(cover))
  }

  remove(id: Id): void {
    this.keep(this.entries.filter(({ path }) => idOf(path) !== id))
  }

  coverFile(id: Id): string | undefined {
    return /^[\da-f]{32}$/.test(id) ? join(this.covers, `${id}.jpg`) : undefined
  }

  putCover(path: string, picture: Uint8Array | null): void {
    const file = this.coverFile(idOf(path))
    if (!file) return
    if (!picture) {
      rmSync(file, { force: true })
    } else if (this.entries.some((entry) => entry.path === path)) {
      mkdirSync(this.covers, { recursive: true })
      writeFileSync(file, picture)
    }
  }

  async list(): Promise<RecentBook[]> {
    return Promise.all(
      this.entries.map(async ({ path, ...entry }) => {
        const id = idOf(path)
        const made = statSync(this.coverFile(id) ?? '', { throwIfNoEntry: false })?.mtimeMs
        return {
          ...entry,
          id,
          missing: await access(path).then(
            () => false,
            () => true,
          ),
          cover: made ? `${origin}/covers/${id}?${made}` : null,
        }
      }),
    )
  }
}
