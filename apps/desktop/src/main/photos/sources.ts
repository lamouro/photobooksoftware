import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Photo } from '@photobook/core'
import { importPhotos } from '@photobook/photos'
import type { PhotoChanges, SourceState } from '../../shared/photos.ts'
import { sourcePathOf } from '../books/copy.ts'
import type { BookSession } from '../books/session.ts'
import { stampOf } from './importing.ts'

type Stamp = NonNullable<Photo['sourceFile']>

const lanes = 16
const confirmed = new Map<string, Stamp>()

const same = (a: Stamp | undefined, b: Stamp) => a?.bytes === b.bytes && a.modified === b.modified

async function fingerprintAt(path: string): Promise<string | undefined> {
  const hash = createHash('sha256')
  return pipeline(createReadStream(path), hash).then(
    () => hash.digest('hex'),
    () => undefined,
  )
}

async function eachAtOnce<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const queue = items.values()
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (const item of queue) await work(item)
    }),
  )
}

export async function checkSources(session: BookSession): Promise<SourceState> {
  const state: SourceState = { missing: [], changed: [], unchecked: [] }
  const photos = Object.values(session.book.photos).filter(
    ({ sourceKind }) => sourceKind === 'file',
  )
  const stored = new Set(
    session.photos
      .keys()
      .flatMap(({ fingerprint, kind }) => (kind === 'original' ? [fingerprint] : [])),
  )
  await eachAtOnce(photos, async (photo) => {
    const { id, fingerprint, sourceFile } = photo
    const sourcePath = sourcePathOf(photo, session.knowsPlace)
    if (photo.sourcePath && !sourcePath) {
      if (!stored.has(fingerprint)) state.unchecked.push(id)
      return
    }
    const stamp = sourcePath ? await stampOf(sourcePath) : undefined
    if (!sourcePath || !stamp) {
      if (!stored.has(fingerprint)) state.missing.push(id)
      return
    }
    const key = `${fingerprint} ${sourcePath}`
    if (same(sourceFile, stamp) || same(confirmed.get(key), stamp)) return
    const found = await fingerprintAt(sourcePath)
    if (found === fingerprint) confirmed.set(key, stamp)
    else if (found) state.changed.push(id)
  })
  return state
}

export async function findSources(session: BookSession, folders: string[]): Promise<PhotoChanges> {
  const { missing, unchecked } = await checkSources(session)
  const entries = await Promise.all(
    folders.map((folder) =>
      readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []),
    ),
  )
  const files = entries
    .flat()
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
  const byName = Map.groupBy(files, (path) => basename(path).toLowerCase())
  const found: PhotoChanges = {}

  async function tryPaths(photo: Photo, paths: string[]): Promise<void> {
    for (const path of paths) {
      if ((await fingerprintAt(path)) !== photo.fingerprint) continue
      const sourceFile = await stampOf(path)
      if (sourceFile) {
        session.allowPaths([{ sourcePath: path }])
        found[photo.id] = { sourcePath: path, sourceFile }
      }
      return
    }
  }

  const photos = [...missing, ...unchecked].flatMap((id) => session.book.photos[id] ?? [])
  await eachAtOnce(photos, (photo) => tryPaths(photo, byName.get(photo.name.toLowerCase()) ?? []))
  const renamed = photos.filter(({ id, sourceFile }) => !found[id] && sourceFile)
  if (!renamed.length) return found
  const bySize = new Map<number, string[]>()
  await eachAtOnce(files, async (path) => {
    const bytes = (await stampOf(path))?.bytes
    if (bytes !== undefined) bySize.set(bytes, [...(bySize.get(bytes) ?? []), path])
  })
  await eachAtOnce(renamed, (photo) => tryPaths(photo, bySize.get(photo.sourceFile!.bytes) ?? []))
  return found
}

export async function readNewVersion(
  session: BookSession,
  photo: Photo | undefined,
  worker: string,
): Promise<Partial<Photo> | null> {
  const sourcePath = photo && sourcePathOf(photo, session.knowsPlace)
  if (!sourcePath) return null
  let changes: Partial<Photo> | null = null
  const sourceFile = await stampOf(sourcePath)
  await importPhotos([sourcePath], {
    worker,
    has: () => false,
    add: ({ photo: { fingerprint, width, height }, preview, thumbnail, fromRawPreview }) => {
      session.photos.put(fingerprint, { preview, thumbnail })
      changes = {
        fingerprint,
        width,
        height,
        fromRawPreview,
        analysis: null,
        ...(sourceFile && { sourceFile }),
      }
    },
  })
  return changes
}
