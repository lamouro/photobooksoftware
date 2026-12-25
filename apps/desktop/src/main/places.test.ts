import { join } from 'node:path'
import { createBook, difference } from '@photobook/core'
import { beforeEach, expect, test, vi } from 'vitest'
import {
  pageId,
  photoFrame,
  photoRecord,
  spec,
} from '../../../../packages/core/tests/sample-book.ts'
import { desk, run, temporaryFolder } from '../../tests/books/testing.ts'
import { readSource } from './books/copy.ts'
import { openBook } from './books/session.ts'
import { fingerprintOf } from './books/photo-store.ts'
import { checkSources, readNewVersion } from './photos/sources.ts'
import { isLocal, Places } from './places.ts'

const { asked, shared, find } = vi.hoisted(() => {
  const paths = new Set<string>()
  const files = new Map<string, Buffer>()
  const look = (path: unknown) => {
    paths.add(String(path))
    const bytes = files.get(String(path))
    return bytes ? Promise.resolve(bytes) : Promise.reject(new Error('Not there'))
  }
  return { asked: paths, shared: files, find: look }
})

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const stat = async (path: unknown) => ({ size: (await find(path)).length, mtimeMs: 1000 })
  return { ...real, readFile: find, stat }
})

beforeEach(() => asked.clear())

const beach = '\\\\server.example\\share\\beach.jpg'

test.each([
  beach,
  '//server.example/share/beach.jpg',
  '\\\\?\\UNC\\server.example\\share\\beach.jpg',
  '\\\\.\\C:\\beach.jpg',
  '\\??\\UNC\\server.example\\share\\beach.jpg',
])('a book that names %s does not make the app look there', async (sourcePath) => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const photo = photoRecord('0'.repeat(64), { sourcePath })
  run(session, [
    { type: 'putPhotos', photos: [photo] },
    { type: 'addObjects', pageId: pageId(session.book, 1), objects: [photoFrame(photo.id)] },
  ])
  session.close()
  const again = await at.open(session.path)
  await again.storeOriginals()
  await again.compact()
  await again.saveCompleteCopy(join(at.settings.booksFolder, 'Copy.pbook'))
  expect(await checkSources(again)).toEqual({ missing: [], changed: [], unchecked: [photo.id] })
  expect(await readNewVersion(again, photo, '')).toBeNull()
  expect(await readSource(photo, again.knowsPlace)).toBeUndefined()
  expect([...asked]).not.toContain(sourcePath)
  again.close()

  const places = new Places(join(temporaryFolder(), 'places.json'))
  places.remember([sourcePath])
  const knowsPlace = (path: string) => places.knows(path)
  const known = await at.opened(openBook(session.path, { ...at.settings, knowsPlace }))
  await known.storeOriginals()
  expect(await checkSources(known)).toEqual({ missing: [photo.id], changed: [], unchecked: [] })
  expect([...asked]).toContain(sourcePath)
})

test('photos in a known network folder are stored, copied and checked', async () => {
  const sourcePath = String.raw`\\nas\photos\2024\beach.jpg`
  const original = Buffer.from('A photo on the home server')
  shared.set(sourcePath, original)
  const places = new Places(join(temporaryFolder(), 'places.json'))
  places.remember([String.raw`\\NAS\Photos\2023\first.jpg`])
  const at = desk()
  const settings = { ...at.settings, knowsPlace: (path: string) => places.knows(path) }
  const session = await at.create(createBook(spec))
  const photo = photoRecord(fingerprintOf(original), {
    sourcePath,
    sourceFile: { bytes: original.length, modified: 1000 },
  })
  run(session, [
    { type: 'putPhotos', photos: [photo] },
    { type: 'addObjects', pageId: pageId(session.book, 1), objects: [photoFrame(photo.id)] },
  ])
  session.close()
  asked.clear()
  const known = await at.opened(openBook(session.path, settings))
  await known.storeOriginals()
  expect([...asked]).toContain(sourcePath)
  expect(known.originalsMissing()).toEqual([])
  expect(await checkSources(known)).toEqual({ missing: [], changed: [], unchecked: [] })
  const copy = join(at.settings.booksFolder, 'Copy.pbook')
  expect(await known.saveCompleteCopy(copy)).toMatchObject({ saved: true, lostPhotos: [] })
})

test('a network folder is known by its server and share, also after a restart', () => {
  const file = join(temporaryFolder(), 'places.json')
  const places = new Places(file)
  places.remember(['C:\\Photos\\a.jpg', '\\\\NAS\\Photos\\2024\\a.jpg', '\\\\?\\D:\\Camera'])
  const again = new Places(file)
  for (const path of [
    '//nas/photos/b.jpg',
    '\\\\?\\UNC\\nas\\photos\\b.jpg',
    '\\\\?\\d:\\Camera\\b.jpg',
  ]) {
    expect(again.knows(path), path).toBe(true)
  }
  for (const path of [
    '\\\\nas\\private\\b.jpg',
    '\\\\other\\photos\\b.jpg',
    '\\\\?\\UNC\\other\\photos\\b.jpg',
    '\\\\nas\\photos\\..\\..\\other\\photos\\b.jpg',
    '\\\\nas',
    '\\\\.\\pipe\\name',
  ]) {
    expect(again.knows(path), path).toBe(false)
  }
  expect(isLocal('C:\\Photos\\a.jpg')).toBe(true)
  expect(isLocal('/photos/a.jpg')).toBe(true)
})

test('a page can only save paths that the app gave out itself', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  const mine = photoRecord('1'.repeat(64), { sourcePath: join(at.settings.booksFolder, 'a.jpg') })
  const strange = photoRecord('2'.repeat(64), { sourcePath: '/private/passport.jpg' })
  session.allowPaths([mine])
  const photos = { [mine.id]: mine, [strange.id]: strange }
  session.save(session.withoutStrangePaths(difference(session.book, { ...session.book, photos })))
  expect(session.book.photos[mine.id]).toEqual(mine)
  expect(session.book.photos[strange.id]).toEqual({ ...strange, sourcePath: null })
  const moved = { photos: { [mine.id]: { sourcePath: strange.sourcePath } } }
  const change = { ...difference(session.book, session.book), ...moved }
  session.save(session.withoutStrangePaths(change))
  expect(session.book.photos[mine.id]?.sourcePath).toBeNull()
})
