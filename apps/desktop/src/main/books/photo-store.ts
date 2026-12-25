import { createHash } from 'node:crypto'
import { type Database, isDamage } from './sqlite.ts'

const photoKinds = ['thumbnail', 'preview', 'original'] as const
export type PhotoKind = (typeof photoKinds)[number]
export type PhotoKey = { fingerprint: string; kind: PhotoKind }
export type PhotoFiles = Partial<Record<PhotoKind, Uint8Array>>

const partSize = 1024 * 1024

export const fingerprintOf = (original: Uint8Array): string =>
  createHash('sha256').update(original).digest('hex')

export const photoTables = `
  CREATE TABLE photo_data (
    fingerprint TEXT NOT NULL, kind TEXT NOT NULL, part INTEGER NOT NULL, bytes BLOB NOT NULL,
    UNIQUE (fingerprint, kind, part)
  );
  CREATE TABLE photo_unused (
    fingerprint TEXT NOT NULL, kind TEXT NOT NULL, since INTEGER NOT NULL,
    PRIMARY KEY (fingerprint, kind)
  ) WITHOUT ROWID;
`

export class PhotoStore {
  readonly stored: PhotoKey[] = []
  private readonly damaged = new Set<string>()
  private readonly database: Database

  constructor(database: Database) {
    this.database = database
  }

  has(fingerprint: string, kind: PhotoKind): boolean {
    if (kind === 'original' && this.damaged.has(fingerprint)) return false
    return this.size({ fingerprint, kind }) > 0
  }

  put(fingerprint: string, files: PhotoFiles): void {
    if (files.original && fingerprintOf(files.original) !== fingerprint) {
      throw new Error('The fingerprint does not match the photo')
    }
    this.database.transaction(() => {
      for (const kind of photoKinds) {
        const bytes = files[kind]
        if (bytes && !(kind === 'original' && this.read(fingerprint, kind))) {
          this.write(fingerprint, kind, bytes)
        }
      }
    })
  }

  private write(fingerprint: string, kind: PhotoKind, bytes: Uint8Array): void {
    this.delete({ fingerprint, kind })
    for (let part = 0; part * partSize < bytes.length; part += 1) {
      this.database.run(
        'INSERT INTO photo_data VALUES (?, ?, ?, ?)',
        fingerprint,
        kind,
        part,
        bytes.subarray(part * partSize, (part + 1) * partSize),
      )
    }
    this.stored.push({ fingerprint, kind })
    if (kind === 'original') this.damaged.delete(fingerprint)
  }

  *parts(fingerprint: string, kind: PhotoKind): Generator<Uint8Array> {
    for (let part = 0; ; part += 1) {
      const [found] = this.database.all<{ bytes: Uint8Array }>(
        'SELECT bytes FROM photo_data WHERE fingerprint = ? AND kind = ? AND part = ?',
        fingerprint,
        kind,
        part,
      )
      if (!found) return
      yield found.bytes
    }
  }

  read(fingerprint: string, kind: PhotoKind): Buffer | undefined {
    const bytes = this.bytes(fingerprint, kind)
    const isWhole = kind === 'original' ? fingerprintOf(bytes) === fingerprint : bytes.length > 0
    if (kind === 'original' && !isWhole) this.damaged.add(fingerprint)
    return isWhole ? bytes : undefined
  }

  private bytes(fingerprint: string, kind: PhotoKind): Buffer {
    try {
      return this.database.snapshot(() => Buffer.concat([...this.parts(fingerprint, kind)]))
    } catch (error) {
      if (isDamage(error)) return Buffer.alloc(0)
      throw error
    }
  }

  size({ fingerprint, kind }: PhotoKey): number {
    const [found] = this.database.all<{ size: number | null }>(
      'SELECT sum(length(bytes)) AS size FROM photo_data WHERE fingerprint = ? AND kind = ?',
      fingerprint,
      kind,
    )
    return found?.size ?? 0
  }

  private delete({ fingerprint, kind }: PhotoKey): void {
    this.database.run(
      'DELETE FROM photo_data WHERE fingerprint = ? AND kind = ?',
      fingerprint,
      kind,
    )
  }

  keys(): PhotoKey[] {
    return this.database.all('SELECT fingerprint, kind FROM photo_data WHERE part = 0')
  }

  markUnused({ fingerprint, kind }: PhotoKey, since: number): void {
    this.database.run(
      'INSERT OR IGNORE INTO photo_unused VALUES (?, ?, ?)',
      fingerprint,
      kind,
      since,
    )
  }

  forget(key: PhotoKey): void {
    this.database.transaction(() => {
      this.delete(key)
      this.markUsed(key)
    })
  }

  markUsed({ fingerprint, kind }: PhotoKey): void {
    this.database.run(
      'DELETE FROM photo_unused WHERE fingerprint = ? AND kind = ?',
      fingerprint,
      kind,
    )
  }

  unusedSince(time: number): PhotoKey[] {
    return this.database.all('SELECT fingerprint, kind FROM photo_unused WHERE since <= ?', time)
  }
}
