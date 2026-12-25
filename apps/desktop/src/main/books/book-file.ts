import { crc32 } from 'node:zlib'
import {
  type Book,
  type Change,
  difference,
  type Guard,
  type Id,
  isShape,
  isWhole,
  type Page,
  photosOn,
  wholeBook,
} from '@photobook/core'
import type { Backup } from '../../shared/books.ts'
import { latestTime, newestFirst } from './backups.ts'
import { type PhotoKey, PhotoStore, photoTables } from './photo-store.ts'
import { Database } from './sqlite.ts'

export class NotABook extends Error {}
export class NewerBook extends Error {
  readonly version: string

  constructor(version: string) {
    super(`This book needs version ${version}`)
    this.version = version
  }
}

const applicationId = 0x50424f4b
const designTables = [
  'meta',
  'spec',
  'theme',
  'styles',
  'stories',
  'photos',
  'albums',
  'chapters',
  'notes',
  'pages',
  'objects',
] as const
type DesignTable = (typeof designTables)[number]

const schema = `
  PRAGMA application_id = ${applicationId};
  ${designTables
    .map(
      (table) => `CREATE TABLE ${table} (
        id TEXT PRIMARY KEY, parent TEXT NOT NULL, place INTEGER NOT NULL,
        data TEXT NOT NULL, crc INTEGER NOT NULL
      ) WITHOUT ROWID;`,
    )
    .join('\n')}
  CREATE INDEX objects_by_page ON objects (parent);
  CREATE TABLE backups (
    takenAt INTEGER PRIMARY KEY, changedAt INTEGER NOT NULL, pages INTEGER NOT NULL,
    data BLOB NOT NULL
  );
  ${photoTables}
`

function tablesIn(database: Database): string[] {
  return database
    .all<{ type: string; name: string; tbl_name: string; sql: string | null }>(
      'SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY name, type',
    )
    .map(({ type, name, tbl_name, sql }) =>
      JSON.stringify([type, name, tbl_name, sql?.replace(/\s+/g, ' ')]),
    )
}

function tablesExpected(): string[] {
  const database = new Database(':memory:', false)
  database.raw.exec(schema)
  const tables = tablesIn(database)
  database.close()
  return tables
}

const knownTables = tablesExpected()
const namesMeta = (table: string) => /^\["\w+","meta"/i.test(table)
const isTime = isWhole(0, latestTime)
const isBackup: Guard<Backup> = isShape({ takenAt: isTime, changedAt: isTime, pages: isWhole(0) })

type Row = { id: Id; parent: Id; place: number; data: string; crc: number }
type Item = { id: Id; parent: Id; place: number; value: unknown }

const checksum = (id: Id, parent: Id, place: number, data: string): number =>
  crc32(JSON.stringify([id, parent, place, data]))

const byId = (items: Item[]) => Object.fromEntries(items.map(({ id, value }) => [id, value]))
const inOrder = (items: Item[]) => items.map(({ value }) => value)

const keyText = ({ fingerprint, kind }: PhotoKey) => `${fingerprint}/${kind}`

export function photosNeeded(book: Book): Map<string, PhotoKey> {
  const placed = photosOn(book)
  return new Map(
    Object.values(book.photos)
      .flatMap(({ id, fingerprint, sourceKind }): PhotoKey[] => [
        { fingerprint, kind: 'thumbnail' },
        { fingerprint, kind: 'preview' },
        ...(placed.has(id) || sourceKind !== 'file'
          ? [{ fingerprint, kind: 'original' as const }]
          : []),
      ])
      .map((key) => [keyText(key), key]),
  )
}

export class BookFile {
  readonly path: string
  readonly photos: PhotoStore
  readonly database: Database

  private constructor(path: string, readOnly: boolean) {
    this.path = path
    this.database = new Database(path, readOnly)
    this.photos = new PhotoStore(this.database)
    this.orClose(() => {
      this.database.raw.exec('PRAGMA synchronous = EXTRA; PRAGMA trusted_schema = OFF')
    })
  }

  static open(path: string, readOnly: boolean, newestFormat = Infinity): BookFile {
    const file = new BookFile(path, readOnly)
    file.orClose(() => file.database.snapshot(() => file.refuseUnknown(newestFormat)))
    return file
  }

  private refuseUnknown(newestFormat: number): void {
    const tables = tablesIn(this.database)
    const format = this.pragma('user_version')
    const hasMeta = String(tables.filter(namesMeta)) === String(knownTables.filter(namesMeta))
    if (format > newestFormat && hasMeta && this.meta('format') === format) {
      throw new NewerBook(String(this.meta('app')))
    }
    if (String(tables) !== String(knownTables)) throw new NotABook()
  }

  static create(path: string, book: Book, format: number, version: string): BookFile {
    const file = new BookFile(path, false)
    file.orClose(() => {
      file.database.raw.exec('PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF')
      file.database.transaction(() => {
        file.database.raw.exec(schema)
        file.replace(book, format, version)
      })
    })
    return file
  }

  private orClose(work: () => void): void {
    try {
      work()
    } catch (error) {
      this.close()
      throw error
    }
  }

  canWrite(): boolean {
    try {
      this.database.transaction(() => {})
      return true
    } catch {
      return false
    }
  }

  private pragma(name: 'application_id' | 'user_version'): number {
    return this.database.all<Record<string, number>>(`PRAGMA ${name}`)[0]?.[name] ?? 0
  }

  private items(table: DesignTable): Item[] {
    return this.database
      .all<Row>(`SELECT * FROM ${table} ORDER BY place, id`)
      .map(({ id, parent, place, data, crc }) => {
        if (checksum(id, parent, place, data) !== crc) throw new Error(`${table} ${id} is damaged`)
        return { id, parent, place, value: JSON.parse(data) as unknown }
      })
  }

  meta(id: 'id' | 'changedAt' | 'format' | 'app'): unknown {
    return this.items('meta').find((item) => item.id === id)?.value
  }

  read(): { format: number; book: unknown } {
    return this.database.snapshot(() => this.readAll())
  }

  private readAll(): { format: number; book: unknown } {
    if (this.pragma('application_id') !== applicationId) throw new NotABook()
    const { format, app: _app, ...details } = byId(this.items('meta'))
    if (format !== this.pragma('user_version')) throw new Error('The format number is damaged')
    for (const table of designTables) {
      const problems = this.database.all<{ quick_check: string }>(`PRAGMA quick_check(${table})`)
      if (problems[0]?.quick_check !== 'ok') throw new Error(`${table} is damaged`)
    }

    const objects = Map.groupBy(this.items('objects'), ({ parent }) => parent)
    const pages = this.items('pages').map(({ id, value }) => ({
      ...(value as Page),
      objects: inOrder(objects.get(id) ?? []),
    }))
    const [cover, ...inside] = pages
    const book = {
      ...details,
      ...byId(this.items('spec')),
      ...byId(this.items('theme')),
      styles: byId(this.items('styles')),
      stories: byId(this.items('stories')),
      photos: byId(this.items('photos')),
      albums: inOrder(this.items('albums')),
      chapters: inOrder(this.items('chapters')),
      notes: inOrder(this.items('notes')),
      cover,
      pages: inside,
    }
    return { format, book }
  }

  private put(table: DesignTable, id: Id, value: unknown, place = 0, parent = ''): void {
    const data = JSON.stringify(value)
    this.database.run(
      `INSERT OR REPLACE INTO ${table} VALUES (?, ?, ?, ?, ?)`,
      id,
      parent,
      place,
      data,
      checksum(id, parent, place, data),
    )
  }

  private putPage(page: Page, place: number): void {
    const { objects: _objects, ...rest } = page
    this.put('pages', page.id, rest, place)
  }

  private putObjects(page: Page): void {
    page.objects.forEach((object, place) => {
      this.put('objects', object.id, object, place, page.id)
    })
  }

  private write(change: Change, book: Book): void {
    const { cover, spec, theme, albums, chapters, notes, ...details } = change.values
    for (const [key, value] of Object.entries(details)) this.put('meta', key, value)
    if (spec) this.put('spec', 'spec', spec)
    if (theme !== undefined) this.put('theme', 'theme', theme)
    for (const [table, list] of Object.entries({ albums, chapters, notes })) {
      if (!list) continue
      this.database.run(`DELETE FROM ${table}`)
      list.forEach((item, place) => {
        this.put(table as DesignTable, item.id, item, place)
      })
    }
    for (const table of ['styles', 'stories', 'photos'] as const) {
      for (const id of Object.keys(change[table])) {
        if (change[table][id]) this.put(table, id, book[table][id])
        else this.database.run(`DELETE FROM ${table} WHERE id = ?`, id)
      }
    }

    const changed = new Set(Object.keys(change.pages))
    if (cover) {
      this.database.run(
        'DELETE FROM objects WHERE parent IN (SELECT id FROM pages WHERE place < 0)',
      )
      this.database.run('DELETE FROM pages WHERE place < 0')
    }
    for (const id of changed) {
      this.database.run('DELETE FROM objects WHERE parent = ?', id)
      if (!change.pages[id]) this.database.run('DELETE FROM pages WHERE id = ?', id)
    }
    if (cover) {
      this.putPage(cover, -1)
      this.putObjects(cover)
    }
    for (const page of book.pages) {
      if (change.pageIds || changed.has(page.id)) this.putPage(page, page.order)
      if (changed.has(page.id)) this.putObjects(page)
    }
  }

  save(before: Book, after: Book): void {
    this.database.transaction(() => {
      this.write(difference(before, after), after)
      this.put('meta', 'changedAt', after.changedAt)
      this.trackPhotos(before, after)
    })
  }

  private trackPhotos(before: Book, after: Book): void {
    if (
      before.photos === after.photos &&
      before.pages === after.pages &&
      before.cover === after.cover &&
      before.insideCovers === after.insideCovers &&
      before.theme === after.theme
    ) {
      return
    }
    const needed = photosNeeded(after)
    const neededBefore = photosNeeded(before)
    const since = Date.parse(after.changedAt)
    for (const [text, key] of neededBefore) {
      if (!needed.has(text)) this.photos.markUnused(key, since)
    }
    for (const [text, key] of needed) if (!neededBefore.has(text)) this.photos.markUsed(key)
  }

  trackAllPhotos(book: Book, now: number): void {
    const needed = photosNeeded(book)
    this.database.transaction(() => {
      for (const key of this.photos.keys()) {
        if (needed.has(keyText(key))) this.photos.markUsed(key)
        else this.photos.markUnused(key, now)
      }
    })
  }

  replace(book: Book, format: number, version: string): void {
    for (const table of designTables) this.database.run(`DELETE FROM ${table}`)
    this.write(wholeBook(book), book)
    const { id, createdAt, changedAt } = book
    for (const [key, value] of Object.entries({ id, createdAt, changedAt, format, app: version })) {
      this.put('meta', key, value)
    }
    this.database.raw.exec(`PRAGMA user_version = ${format}`)
  }

  setId(id: Id): void {
    this.database.transaction(() => this.put('meta', 'id', id))
  }

  backups(): Backup[] {
    return this.database
      .all('SELECT takenAt, changedAt, pages FROM backups')
      .filter(isBackup)
      .toSorted(newestFirst)
  }

  backup(takenAt: number): Uint8Array | undefined {
    return this.database.all<{ data: Uint8Array }>(
      'SELECT data FROM backups WHERE takenAt = ?',
      takenAt,
    )[0]?.data
  }

  putBackup({ takenAt, changedAt, pages }: Backup, data: Uint8Array): void {
    this.database.run('DELETE FROM backups WHERE changedAt = ?', changedAt)
    this.database.run(
      'INSERT OR REPLACE INTO backups VALUES (?, ?, ?, ?)',
      takenAt,
      changedAt,
      pages,
      data,
    )
  }

  deleteBackup({ takenAt }: Backup): void {
    this.database.run('DELETE FROM backups WHERE takenAt = ?', takenAt)
  }

  close(): void {
    this.database.close()
  }
}
