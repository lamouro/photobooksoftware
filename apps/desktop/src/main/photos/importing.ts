import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import {
  type Id,
  type Photo,
  type PhotoSource,
  type SaveFailure,
  usualEnhance,
} from '@photobook/core'
import { importPhotos, type Outcome } from '@photobook/photos'
import type { ImportProgress, ImportSummary } from '../../shared/photos.ts'
import type { BookSession } from '../books/session.ts'
import { failureOf } from '../books/sqlite.ts'

type Options = {
  worker: string
  seen: Map<string, Id>
  skipDuplicates: boolean
  autoEnhance?: boolean
  signal: AbortSignal
  sourceKind?: PhotoSource
  unpackIn?: string
  onProgress: (progress: ImportProgress) => void
  onAdded: (photos: Photo[]) => void
}

const batchTime = 200

export async function stampOf(path: string): Promise<Photo['sourceFile']> {
  const about = await stat(path).catch(() => undefined)
  return about && { bytes: about.size, modified: Math.round(about.mtimeMs) }
}

export async function importInto(
  session: BookSession,
  paths: string[],
  { worker, seen, skipDuplicates, autoEnhance, signal, onProgress, onAdded, ...rest }: Options,
): Promise<ImportSummary> {
  const known = new Map(seen)
  for (const { fingerprint, id } of Object.values(session.book.photos)) known.set(fingerprint, id)
  const added: Id[] = []
  const sentIds: Id[] = []
  let waiting: Photo[] = []
  let sentAt = Date.now()
  let failure: SaveFailure | null = null
  const result = await importPhotos(paths, {
    worker,
    signal,
    ...rest,
    keepDuplicates: !skipDuplicates,
    has: (fingerprint) => known.has(fingerprint),
    add: async ({ photo, original, preview, thumbnail, fromRawPreview }) => {
      const sourceFile = photo.sourcePath ? await stampOf(photo.sourcePath) : undefined
      session.photos.put(photo.fingerprint, {
        thumbnail,
        preview,
        ...(photo.sourceKind !== 'file' && { original }),
      })
      known.set(photo.fingerprint, photo.id)
      seen.set(photo.fingerprint, photo.id)
      added.push(photo.id)
      session.allowPaths([photo])
      waiting.push({
        ...photo,
        addedAt: new Date().toISOString(),
        ...(sourceFile && { sourceFile }),
        ...(fromRawPreview && { fromRawPreview }),
        ...(autoEnhance && photo.sourceKind !== 'pdf' && { enhance: usualEnhance }),
      })
      if (Date.now() - sentAt < batchTime) return
      onAdded(waiting)
      sentIds.push(...waiting.map(({ id }) => id))
      waiting = []
      sentAt = Date.now()
    },
    onProgress,
  }).catch((error: unknown) => {
    failure = failureOf(error)
    return { outcomes: [], counts: { added: added.length, duplicate: 0, skipped: 0, cancelled: 0 } }
  })
  const { outcomes, counts } = result
  const idOf = (outcome: Outcome) => {
    if (outcome.kind === 'added') return outcome.photoId
    return outcome.kind === 'duplicate' ? known.get(outcome.fingerprint) : undefined
  }
  const inAlbums = outcomes.filter(({ album }) => album)
  return {
    added: counts.added,
    duplicates: counts.duplicate,
    skipped: outcomes.flatMap((outcome) =>
      outcome.kind === 'skipped' ? [{ name: basename(outcome.path), reason: outcome.reason }] : [],
    ),
    cancelled: counts.cancelled,
    failure,
    photoIds: failure ? added : outcomes.flatMap((outcome) => idOf(outcome) ?? []),
    albums: [...Map.groupBy(inAlbums, ({ album = '' }) => album)].map(([name, inAlbum]) => ({
      name,
      photoIds: [...new Set(inAlbum.flatMap((outcome) => idOf(outcome) ?? []))],
    })),
    sentIds,
    lastPhotos: waiting,
  }
}
