import { closeSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import { type Book, newId, type Photo } from '@photobook/core'
import { timeAfter } from './backups.ts'
import { BookFile, photosNeeded } from './book-file.ts'
import { takeLock } from './lock.ts'
import { fingerprintOf, type PhotoKey, type PhotoStore } from './photo-store.ts'
import { isLocal } from '../places.ts'
import { attempt } from './sqlite.ts'

export async function readSource({
  sourcePath,
  fingerprint,
}: Photo): Promise<Uint8Array | undefined> {
  if (!sourcePath) return undefined
  const original = await readFile(sourcePath).catch(() => undefined)
  return original && fingerprintOf(original) === fingerprint ? original : undefined
}

const isNearby = ({ sourcePath }: Photo) => sourcePath !== null && isLocal(sourcePath)

export const hasSource = async (photo: Photo): Promise<boolean> =>
  isNearby(photo) && (await readSource(photo)) !== undefined

export async function storeOriginal(
  photos: () => PhotoStore,
  photo: Photo,
  read = () => readSource(photo),
): Promise<boolean> {
  if (photos().read(photo.fingerprint, 'original')) return true
  const original = await read()
  if (original) photos().put(photo.fingerprint, { original })
  return original !== undefined
}

export function copyStored(source: BookFile, target: BookFile, keys: PhotoKey[]): void {
  for (const { fingerprint, kind } of keys) {
    const bytes = attempt(() => source.photos.read(fingerprint, kind))
    if (bytes) target.photos.put(fingerprint, { [kind]: bytes })
  }
}

export type Watched = {
  signal?: AbortSignal
  onProgress?: (progress: { done: number; total: number }) => void
}

async function copyPhotos(
  source: BookFile | undefined,
  target: BookFile,
  book: Book,
  { signal, onProgress }: Watched,
) {
  const needed = photosNeeded(book)
  const stored = attempt(() => source?.photos.keys()) ?? []
  const keys = new Map<string, PhotoKey>([
    ...stored.map((key) => [`${key.fingerprint}/${key.kind}`, key] as const),
    ...needed,
  ])
  let done = 0
  for (const { fingerprint, kind } of keys.values()) {
    signal?.throwIfAborted()
    if (source && !source.database.raw.isOpen) throw new Error('The book was closed')
    onProgress?.({ done: done++, total: keys.size })
    if (source) copyStored(source, target, [{ fingerprint, kind }])
    await setImmediate()
  }
  const lost = new Set<string>()
  for (const photo of Object.values(book.photos)) {
    signal?.throwIfAborted()
    const { fingerprint, name } = photo
    const isFound = needed.has(`${fingerprint}/original`)
      ? target.photos.has(fingerprint, 'original') ||
        (isNearby(photo) && (await storeOriginal(() => target.photos, photo)))
      : target.photos.has(fingerprint, 'thumbnail') || target.photos.has(fingerprint, 'preview')
    if (!isFound) lost.add(name)
  }
  return [...lost]
}

function copyBackups(source: BookFile | undefined, target: BookFile): void {
  for (const backup of attempt(() => source?.backups()) ?? []) {
    const data = attempt(() => source?.backup(backup.takenAt))
    if (data) target.putBackup(backup, data)
  }
}

export async function writeCopy(
  source: BookFile | undefined,
  book: Book,
  path: string,
  { format, version }: { format: number; version: string },
  watched: Watched = {},
): Promise<string[]> {
  const lock = takeLock(path)
  if (typeof lock === 'string') throw new Error(`The new book cannot be written: ${lock}`)
  const partial = `${path}.partial`
  let target: BookFile | undefined
  try {
    rmSync(partial, { force: true })
    const backups = attempt(() => source?.backups()) ?? []
    const newest = Math.max(0, ...backups.map((backup) => backup.changedAt))
    const changedAt = newest > Date.parse(book.changedAt) ? timeAfter(newest) : book.changedAt
    target = BookFile.create(partial, { ...book, id: newId(), changedAt }, format, version)
    const lost = await copyPhotos(source, target, book, watched)
    copyBackups(source, target)
    target.close()
    const handle = openSync(partial, 'r+')
    fsyncSync(handle)
    closeSync(handle)
    rmSync(`${path}-journal`, { force: true })
    renameSync(partial, path)
    return lost
  } catch (error) {
    target?.close()
    rmSync(partial, { force: true })
    throw error
  } finally {
    lock.release()
  }
}
