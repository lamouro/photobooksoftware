import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { type Command, createBook, type Photo } from '@photobook/core'
import sharp from 'sharp'
import { expect, test, vi } from 'vitest'
import { pageId, photoFrame, spec } from '../../../../../packages/core/tests/sample-book.ts'
import { type Desk, desk, run } from '../../../tests/books/testing.ts'
import { fingerprintOf } from '../books/photo-store.ts'
import type { BookSession } from '../books/session.ts'
import { importInto } from './importing.ts'
import { checkSources, findSources, readNewVersion } from './sources.ts'

vi.setConfig({ testTimeout: 60_000 })

const worker = join(import.meta.dirname, '../../../../../packages/photos/src/worker.ts')

const picture = (shade: number, width = 60, height = 40) =>
  sharp({ create: { width, height, channels: 3, background: { r: shade, g: 90, b: 9 } } })
    .png()
    .toBuffer()

async function shoot(at: Desk, count: number): Promise<string> {
  const folder = join(at.settings.booksFolder, '../Camera')
  mkdirSync(join(folder, 'more'), { recursive: true })
  for (let index = 0; index < count; index += 1) {
    const inside = index % 2 ? 'more' : ''
    writeFileSync(join(folder, inside, `IMG_${index}.jpg`), await picture(index))
  }
  return folder
}

async function add(
  session: BookSession,
  paths: string[],
  options: { sourceKind?: 'google' | 'phone'; skipDuplicates?: boolean } = {},
) {
  const photos: Photo[] = []
  const summary = await importInto(session, paths, {
    worker,
    seen: new Map(),
    skipDuplicates: true,
    signal: new AbortController().signal,
    onProgress: () => {},
    onAdded: (added) => photos.push(...added),
    ...options,
  })
  photos.push(...summary.lastPhotos)
  if (photos.length) run(session, [{ type: 'putPhotos', photos }])
  return { summary, photos }
}

const place = (session: BookSession, photo: Photo): Command[] => [
  { type: 'addObjects', pageId: pageId(session.book, 4), objects: [photoFrame(photo.id)] },
]

test('an unplaced photo keeps its preview only, and placing it copies the original in', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const folder = await shoot(at, 2)
  const { summary, photos } = await add(session, [folder])
  expect(summary).toMatchObject({ added: 2, duplicates: 0, skipped: [], cancelled: 0 })
  expect(photos[0]).toMatchObject({ sourceFile: { bytes: expect.any(Number) } })
  const [photo] = photos
  const has = (kind: 'thumbnail' | 'preview' | 'original') =>
    session.photos.has(photo!.fingerprint, kind)
  expect([has('thumbnail'), has('preview'), has('original')]).toEqual([true, true, false])
  run(session, place(session, photo!))
  await session.storeOriginals()
  expect(session.photos.read(photo!.fingerprint, 'original')).toEqual(
    readFileSync(photo!.sourcePath!),
  )
  rmSync(folder, { recursive: true })
  const { missing } = await checkSources(session)
  expect(missing).toEqual([photos[1]!.id])
})

test('an original that was not copied in time is copied when the book opens again', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const { photos } = await add(session, [await shoot(at, 1)])
  run(session, place(session, photos[0]!))
  session.close()
  const again = await at.open(session.path)
  await again.storeOriginals()
  expect(again.photos.has(photos[0]!.fingerprint, 'original')).toBe(true)
})

test.each(['google', 'phone'] as const)('a photo from %s is stored whole', async (sourceKind) => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const { photos } = await add(session, [await shoot(at, 1)], { sourceKind })
  expect(photos[0]).toMatchObject({ sourceKind, sourcePath: null })
  expect(session.photos.has(photos[0]!.fingerprint, 'original')).toBe(true)
  expect(await checkSources(session)).toEqual({ missing: [], changed: [], unchecked: [] })
})

test('photos already here are counted, or added again when that is chosen', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const folder = await shoot(at, 3)
  const first = await add(session, [folder])
  const again = await add(session, [folder])
  expect(again.summary).toMatchObject({ added: 0, duplicates: 3 })
  expect(again.summary.photoIds.toSorted()).toEqual(first.summary.photoIds.toSorted())
  const third = await add(session, [folder], { skipDuplicates: false })
  expect(third.summary).toMatchObject({ added: 3, duplicates: 0 })
  expect(Object.keys(session.book.photos)).toHaveLength(6)
})

test('files that are not photos are listed with a reason', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const folder = await shoot(at, 1)
  writeFileSync(join(folder, 'notes.jpg'), 'words')
  writeFileSync(join(folder, 'nothing.jpg'), '')
  const { summary } = await add(session, [folder])
  expect(summary.added).toBe(1)
  expect(summary.skipped.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([
    { name: 'notes.jpg', reason: 'not-a-photo' },
    { name: 'nothing.jpg', reason: 'empty' },
  ])
})

test('a moved folder of 100 photos is found again with one choice', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const folder = await shoot(at, 100)
  const { photos } = await add(session, [folder])
  expect(photos).toHaveLength(100)
  const moved = `${folder} 2024`
  renameSync(folder, moved)
  renameSync(join(moved, 'IMG_0.jpg'), join(moved, 'Beach.jpg'))
  writeFileSync(join(moved, 'IMG_2.jpg'), await picture(200))
  expect((await checkSources(session)).missing).toHaveLength(100)
  const changes = await findSources(session, [moved])
  expect(Object.keys(changes)).toHaveLength(99)
  run(session, [
    {
      type: 'putPhotos',
      photos: Object.entries(changes).map(([id, values]) => ({
        ...session.book.photos[id]!,
        ...values,
      })),
    },
  ])
  const { missing, changed } = await checkSources(session)
  expect(missing.map((id) => session.book.photos[id]?.name)).toEqual(['IMG_2.jpg'])
  expect(changed).toEqual([])
  const beach = Object.values(session.book.photos).find(({ name }) => name === 'IMG_0.jpg')
  expect(beach?.sourcePath).toBe(join(moved, 'Beach.jpg'))
})

test('a photo edited outside the app is noticed, and its new version is read on request', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const folder = await shoot(at, 3)
  const { photos } = await add(session, [folder])
  const touched = join(folder, 'IMG_0.jpg')
  utimesSync(touched, new Date(1e12), new Date(1e12))
  const edited = photos.find(({ name }) => name === 'IMG_1.jpg')!
  writeFileSync(edited.sourcePath!, await picture(250, 80, 80))
  expect(await checkSources(session)).toEqual({ missing: [], changed: [edited.id], unchecked: [] })
  const changes = await readNewVersion(session, edited, worker)
  expect(changes).toMatchObject({
    fingerprint: fingerprintOf(readFileSync(edited.sourcePath!)),
    width: 80,
    height: 80,
  })
  run(session, [{ type: 'putPhotos', photos: [{ ...edited, ...changes }] }])
  expect(await checkSources(session)).toEqual({ missing: [], changed: [], unchecked: [] })
  expect(session.photos.has(changes!.fingerprint!, 'thumbnail')).toBe(true)
  writeFileSync(edited.sourcePath!, 'broken')
  expect(await readNewVersion(session, session.book.photos[edited.id], worker)).toBeNull()
  expect(readdirSync(folder)).toContain('IMG_2.jpg')
})
