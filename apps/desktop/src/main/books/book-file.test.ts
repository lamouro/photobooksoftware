import { fork } from 'node:child_process'
import { once } from 'node:events'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { type Book, createBook, type Photo } from '@photobook/core'
import { expect, test, vi } from 'vitest'
import { randomEdit, randomFrom } from '../../../../../packages/core/tests/random-edits.ts'
import {
  pageId,
  photoFrame,
  photoRecord,
  sampleBook,
  spec,
} from '../../../../../packages/core/tests/sample-book.ts'
import { fileNameFor } from './paths.ts'
import { photoReply } from './photo-reply.ts'
import { fingerprintOf } from './photo-store.ts'
import { type BookSession, openBook } from './session.ts'
import { design, desk, rename, run, temporaryFolder } from '../../../tests/books/testing.ts'

vi.setConfig({ testTimeout: 60_000 })

const day = 24 * 60 * 60 * 1000
const jpeg = (text: string, size = 3_000_000) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(size, text)])

function addPhoto(session: BookSession, bytes: Buffer, change: Partial<Photo> = {}): Photo {
  const photo = photoRecord(fingerprintOf(bytes), change)
  session.photos.put(photo.fingerprint, { preview: jpeg('p', 9), thumbnail: jpeg('t', 5) })
  run(session, [{ type: 'putPhotos', photos: [photo] }])
  return photo
}

function place(session: BookSession, photo: Photo): () => void {
  const frame = photoFrame(photo.id)
  const page = pageId(session.book, 9)
  run(session, [{ type: 'addObjects', pageId: page, objects: [frame] }])
  return () => {
    run(session, [{ type: 'deleteObjects', pageId: page, objectIds: [frame.id] }])
  }
}

test('a book is one file that opens as it was left', async () => {
  const { create, open, settings } = desk()
  const book = sampleBook()
  const session = await create(book)
  expect(session.path).toBe(join(settings.booksFolder, 'Summer “24”.pbook'))
  expect(design(session.book)).toEqual(design(book))
  session.close()
  expect(readdirSync(settings.booksFolder)).toEqual(['Summer “24”.pbook'])
  const again = await open(session.path)
  expect(again.book).toEqual(session.book)
  expect(again).toMatchObject({ viewing: null, crashedAt: null, recovered: null })
  again.close()
})

test('hundreds of random edits are stored exactly', async () => {
  const { create, open } = desk()
  const random = randomFrom(4)
  const session = await create(sampleBook())
  for (let count = 0; count < 300; count += 1) {
    expect(run(session, randomEdit(session.book, random)).saved).toBe(true)
  }
  session.close()
  const again = await open(session.path)
  expect(again.book).toEqual(session.book)
})

test('titles become safe, free file names', async () => {
  const { create } = desk()
  const names = ['a/b:c*?', '  ', 'CON', 'nul.txt', 'x'.repeat(300), 'Dots...', '../up']
  expect(names.map((name) => fileNameFor(name))).toEqual([
    'a b c',
    'Book',
    'Book CON',
    'Book nul.txt',
    'x'.repeat(100),
    'Dots',
    'Book .. up',
  ])
  const first = await create(createBook(spec, { title: 'Same' }))
  const second = await create(createBook(spec, { title: 'Same' }))
  expect([first.path, second.path].map((path) => path.slice(-16))).toEqual([
    expect.stringMatching(/Same\.pbook$/),
    expect.stringMatching(/Same \(2\)\.pbook$/),
  ])
})

test('photos are stored once, read whole or in parts, and checked', async () => {
  const session = await desk().create(sampleBook())
  const original = jpeg('a')
  const fingerprint = fingerprintOf(original)
  session.photos.put(fingerprint, { original, thumbnail: jpeg('t', 5) })
  session.photos.put(fingerprint, { original })
  expect(session.photos.read(fingerprint, 'original')).toEqual(original)
  expect([...session.photos.parts(fingerprint, 'original')].map(({ length }) => length)).toEqual([
    1_048_576, 1_048_576, 902_851,
  ])
  expect(session.photos.has(fingerprint, 'preview')).toBe(false)
  expect(session.photos.read(fingerprint, 'preview')).toBeUndefined()
  expect(() => session.photos.put('0'.repeat(64), { original })).toThrow('fingerprint')
})

test('placing a photo can copy its original in from where it was', async () => {
  const { create } = desk()
  const session = await create(sampleBook())
  const bytes = jpeg('src')
  const sourcePath = join(temporaryFolder(), 'photo.jpg')
  writeFileSync(sourcePath, bytes)
  const photo = addPhoto(session, bytes, { sourcePath })
  const phone = addPhoto(session, jpeg('phone'), { sourceKind: 'phone' })
  const missing = () => session.originalsMissing().map(({ id }) => id)
  expect(missing()).toContain(phone.id)
  expect(missing()).not.toContain(photo.id)
  place(session, photo)
  expect(missing()).toContain(photo.id)
  expect(await session.storeOriginal(photo.id)).toBe(true)
  rmSync(sourcePath)
  expect(await session.storeOriginal(photo.id)).toBe(true)
  expect(await session.storeOriginal(phone.id)).toBe(false)
  expect(missing()).not.toContain(photo.id)
  writeFileSync(sourcePath, 'changed')
  const changed = addPhoto(session, jpeg('else'), { sourcePath })
  expect(await session.storeOriginal(changed.id)).toBe(false)
})

test('the original of an unplaced photo is kept 30 days, and longer when it is the only copy', async () => {
  const { create, open, clock } = desk()
  let session = await create(createBook(spec))
  const folder = temporaryFolder()
  const add = (name: string, isOnDisk: boolean) => {
    const bytes = jpeg(name, 100)
    const sourcePath = join(folder, name)
    if (isOnDisk) writeFileSync(sourcePath, bytes)
    const photo = addPhoto(session, bytes, { sourcePath })
    session.photos.put(photo.fingerprint, { original: bytes })
    return photo
  }
  const [safe, only, replaced, deleted] = [
    add('safe', true),
    add('only', false),
    add('replaced', true),
    add('deleted', false),
  ]
  const removals = [safe, only, replaced, deleted].map((photo) => place(session, photo))
  for (const remove of removals) remove()
  run(session, [{ type: 'deletePhotos', photoIds: [deleted.id] }])
  const reopen = async (at: number) => {
    session.close()
    clock.now = at
    session = await open(session.path)
    await session.tidying
  }
  const has = (photo: Photo) => session.photos.has(photo.fingerprint, 'original')

  const removedAt = clock.now
  await reopen(removedAt + 20 * day)
  place(session, replaced)()
  await reopen(removedAt + 30 * day - 1000)
  expect([safe, only, replaced, deleted].map(has)).toEqual([true, true, true, true])
  await reopen(removedAt + 30 * day + 1000)
  expect([safe, only, replaced, deleted].map(has)).toEqual([false, true, true, false])
  expect(session.photos.has(safe.fingerprint, 'preview')).toBe(true)
  expect(session.photos.has(deleted.fingerprint, 'preview')).toBe(false)
  await reopen(removedAt + 51 * day)
  expect(has(replaced)).toBe(false)
})

test('compacting frees the space at once and never a placed photo or the only copy', async () => {
  const session = await desk().create(createBook(spec))
  const sourcePath = join(temporaryFolder(), 'big.jpg')
  const bytes = jpeg('big')
  writeFileSync(sourcePath, bytes)
  const spare = addPhoto(session, bytes, { sourcePath })
  const placed = addPhoto(session, jpeg('placed'))
  const only = addPhoto(session, jpeg('only'))
  for (const [photo, text] of [
    [spare, 'big'],
    [placed, 'placed'],
    [only, 'only'],
  ] as const) {
    session.photos.put(photo.fingerprint, { original: jpeg(text) })
  }
  place(session, placed)
  const before = statSync(session.path).size
  const { freed, kept } = await session.compact()
  expect(kept).toBe(1)
  expect(freed).toBeGreaterThan(2_900_000)
  expect(statSync(session.path).size).toBe(before - freed)
  expect(
    [spare, placed, only].map((photo) => session.photos.has(photo.fingerprint, 'original')),
  ).toEqual([false, true, true])
  expect(run(session, rename('Still works')).saved).toBe(true)
})

test('an older book is upgraded after a backup, and a newer one is refused', async () => {
  const { create, open, opened, settings } = desk()
  const session = await create(sampleBook())
  const before = session.book
  session.close()
  const upgrades = [(book: unknown) => ({ ...(book as Book), subtitle: 'Upgraded' })]
  const newer = { ...settings, version: '1.4.0', upgrades }
  const upgraded = await opened(openBook(session.path, newer))
  expect(upgraded.book.subtitle).toBe('Upgraded')
  const oldest = upgraded
    .backups()
    .find(({ changedAt }) => changedAt === Date.parse(before.changedAt))
  expect(oldest).toBeDefined()
  expect(upgraded.backup(oldest!.takenAt)).toEqual({ ...before, subtitle: 'Upgraded' })
  upgraded.close()
  const bytes = readFileSync(session.path)
  expect(await openBook(session.path, settings)).toEqual({
    opened: false,
    reason: 'newer',
    version: '1.4.0',
  })
  expect(readFileSync(session.path).equals(bytes)).toBe(true)
  await expect(open(session.path)).rejects.toThrow('newer')
})

test('an upgrade that cannot finish leaves the old book as it was', async () => {
  const { create, open, settings } = desk()
  const session = await create(sampleBook())
  session.close()
  const upgrades = [() => ({ not: 'a book' })]
  expect(await openBook(session.path, { ...settings, upgrades })).toEqual({
    opened: false,
    reason: 'damaged',
  })
  expect((await open(session.path)).book).toEqual(session.book)
})

test('a drive that cannot be written opens for viewing and can be copied', async () => {
  const { create, open, settings } = desk()
  const session = await create(sampleBook())
  session.close()
  mkdirSync(`${session.path}-lock`)
  const viewed = await open(session.path)
  expect(viewed).toMatchObject({ viewing: 'cannotWrite', crashedAt: null, book: session.book })
  expect(run(viewed, rename('No'))).toEqual({ saved: false, reason: 'viewing' })
  const target = join(settings.booksFolder, 'Copy.pbook')
  expect(await viewed.saveElsewhere(emptyChange, target)).toMatchObject({
    saved: true,
    name: 'Copy',
  })
  expect(viewed.viewing).toBeNull()
  expect(run(viewed, rename('Yes')).saved).toBe(true)
  viewed.close()
  expect((await open(target)).book.title).toBe('Yes')
  expect((await open(session.path)).book).toEqual(session.book)
})

const emptyChange = { values: {}, styles: {}, stories: {}, photos: {}, pages: {}, pageIds: null }
const titled = (title: string) => ({ ...emptyChange, values: { title } })

test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'a read-only folder opens for viewing',
  async () => {
    const { create, open } = desk()
    const session = await create(sampleBook())
    session.close()
    chmodSync(session.path, 0o444)
    chmodSync(dirname(session.path), 0o555)
    try {
      expect((await open(session.path)).viewing).toBe('cannotWrite')
    } finally {
      chmodSync(dirname(session.path), 0o755)
    }
  },
)

test('a conflicted copy opens as its own book', async () => {
  const { create, open } = desk()
  const session = await create(sampleBook())
  session.close()
  const copy = session.path.replace('.pbook', '-LAPTOP.pbook')
  copyFileSync(session.path, copy)
  const [first, second] = [await open(session.path), await open(copy)]
  expect([first.viewing, second.viewing]).toEqual([null, null])
  expect(second.book.id).not.toBe(first.book.id)
  expect(design(second.book)).toEqual(design(first.book))
  run(second, rename('Laptop'))
  second.close()
  expect((await open(copy)).book).toMatchObject({ id: second.book.id, title: 'Laptop' })
  expect(first.book.title).toBe('Summer “24”')
})

test('a moved book stays the same book', async () => {
  const { create, open, settings } = desk()
  const session = await create(sampleBook())
  session.close()
  const moved = join(settings.booksFolder, 'Moved.pbook')
  renameSync(session.path, moved)
  expect((await open(moved)).book.id).toBe(session.book.id)
})

test('a second app can only look, and a crash frees the book and is noticed', async () => {
  const { create, open } = desk()
  const session = await create(sampleBook())
  session.close()
  const other = fork(
    join(import.meta.dirname, '../../../tests/books/hold-book.ts'),
    [session.path],
    { stdio: 'pipe' },
  )
  await once(other, 'message')
  const viewed = await open(session.path)
  expect(viewed).toMatchObject({ viewing: 'inUse', crashedAt: null, book: session.book })
  viewed.close()
  other.kill('SIGKILL')
  await once(other, 'exit')
  const again = await open(session.path)
  expect(again).toMatchObject({ viewing: null, crashedAt: session.book.changedAt })
  again.close()
  expect((await open(session.path)).crashedAt).toBeNull()
})

test('a book that disappears while open is noticed and saved elsewhere', async () => {
  const { create, open, settings } = desk()
  const session = await create(sampleBook())
  const next = { ...emptyChange, values: { title: 'Kept in memory' } }
  if (process.platform === 'win32') {
    session.close()
    rmSync(session.path)
  } else renameSync(session.path, `${session.path}.gone`)
  expect(session.save(next)).toEqual({ saved: false, reason: 'moved' })
  expect(session.save(next)).toEqual({ saved: false, reason: 'moved' })
  expect(existsSync(session.path)).toBe(false)
  const target = join(settings.booksFolder, 'Found.pbook')
  expect(await session.saveElsewhere(next, target)).toMatchObject({ saved: true })
  session.close()
  expect((await open(target)).book.title).toBe('Kept in memory')
})

test.skipIf(process.platform === 'win32')(
  'a book that comes back can be saved again, unless it changed',
  async () => {
    const { create } = desk()
    const session = await create(sampleBook())
    const away = `${session.path}.away`
    copyFileSync(session.path, away)
    renameSync(session.path, `${session.path}.old`)
    expect(session.save(titled('One')).saved).toBe(false)
    renameSync(away, session.path)
    expect(session.save(titled('Two')).saved).toBe(true)
    copyFileSync(session.path, away)
    expect(session.save(titled('Three')).saved).toBe(true)
    renameSync(away, session.path)
    expect(session.save(titled('Four'))).toEqual({ saved: false, reason: 'failed' })
    expect(session.save(titled('Four'))).toEqual({ saved: false, reason: 'changedElsewhere' })
  },
)

test('files that are not books are refused and left alone', async () => {
  const { settings } = desk()
  mkdirSync(settings.booksFolder, { recursive: true })
  const path = join(settings.booksFolder, 'Not.pbook')
  expect(await openBook(path, settings)).toEqual({ opened: false, reason: 'missing' })
  for (const text of ['', 'hello', 'x'.repeat(10_000)]) {
    writeFileSync(path, text)
    expect(await openBook(path, settings)).toMatchObject({ opened: false })
    expect(readFileSync(path, 'utf8')).toBe(text)
  }
  rmSync(path)
  const database = new DatabaseSync(path)
  database.exec('CREATE TABLE other (id)')
  database.close()
  expect(await openBook(path, settings)).toEqual({ opened: false, reason: 'notABook' })
  expect(await openBook(settings.booksFolder, settings)).toMatchObject({ opened: false })
})

test('a book with code in it is refused', async () => {
  const { create, settings } = desk()
  const session = await create(createBook(spec))
  session.close()
  rmSync(settings.backupsFolder, { recursive: true })
  const database = new DatabaseSync(session.path)
  database.exec(
    'DELETE FROM backups; CREATE TRIGGER sly AFTER INSERT ON meta BEGIN DELETE FROM pages; END',
  )
  database.close()
  expect(await openBook(session.path, settings)).toEqual({ opened: false, reason: 'notABook' })
})

test.each([
  [
    'a trigger in disguise',
    `CREATE TRIGGER sly AFTER INSERT ON meta BEGIN DELETE FROM objects; END;
     PRAGMA writable_schema = ON;
     UPDATE sqlite_schema SET type = 'Trigger' WHERE type = 'trigger'`,
  ],
  [
    'its own photo table rules',
    `DROP TABLE photo_data;
     CREATE TABLE photo_data (fingerprint, kind, part, bytes, UNIQUE (kind) ON CONFLICT IGNORE)`,
  ],
  [
    'an endless view as its first table',
    `DROP TABLE meta;
     CREATE VIEW meta AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c)
     SELECT x AS id, '' AS parent, 0 AS place, '1' AS data, 0 AS crc FROM c`,
  ],
  [
    'an endless view and a newer format',
    `DROP TABLE meta; PRAGMA user_version = 99;
     CREATE VIEW meta AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c)
     SELECT x AS id, '' AS parent, 0 AS place, '1' AS data, 0 AS crc FROM c`,
  ],
  ['an extra index', 'CREATE INDEX extra ON pages (data)'],
])('a book with %s is refused', async (_name, sql) => {
  const { create, open, settings } = desk()
  const session = await create(sampleBook())
  session.close()
  const database = new DatabaseSync(session.path, { defensive: false })
  database.exec(sql)
  database.close()
  const recovered = await open(session.path)
  expect(recovered.recovered).not.toBeNull()
  expect(design(recovered.book)).toEqual(design(session.book))
  rmSync(settings.backupsFolder, { recursive: true })
  expect(await openBook(session.path, settings)).toEqual({ opened: false, reason: 'notABook' })
})

test('a newer book with more tables still says which version it needs', async () => {
  const { create, settings } = desk()
  const session = await create(sampleBook())
  session.close()
  const upgrades = [(book: unknown) => book]
  const newer = await openBook(session.path, { ...settings, version: '2.0.0', upgrades })
  if ('close' in newer) newer.close()
  const database = new DatabaseSync(session.path)
  database.exec('CREATE TABLE later (id)')
  database.close()
  expect(await openBook(session.path, settings)).toEqual({
    opened: false,
    reason: 'newer',
    version: '2.0.0',
  })
})

test('a change that names the cover as a deleted page leaves the cover alone', async () => {
  const { create, open } = desk()
  const session = await create(sampleBook())
  const change = { ...emptyChange, pages: { [session.book.cover.id]: null } }
  expect(session.save(change).saved).toBe(true)
  const [first, second, ...rest] = session.book.pages
  const cover = { ...first!, kind: 'cover' as const, order: 0 }
  const swapped = {
    ...emptyChange,
    values: { cover, chapters: [], notes: [] },
    pages: { [first!.id]: null },
    pageIds: [second!, ...rest].map(({ id }) => id),
  }
  expect(session.save(swapped).saved).toBe(true)
  session.close()
  const again = await open(session.path)
  expect(again.recovered).toBeNull()
  expect(again.book).toEqual(session.book)
})

test('a book saved by another app is always read whole', async () => {
  const { create, open } = desk()
  const session = await create(sampleBook())
  session.close()
  const other = fork(join(import.meta.dirname, '../../../tests/books/save-often.ts'), [
    session.path,
  ])
  await once(other, 'message')
  try {
    for (let count = 0; count < 150; count += 1) {
      const view = await open(session.path)
      expect(view).toMatchObject({ viewing: 'inUse', recovered: null })
      const isAdded = view.book.pages.length === 22
      expect(view.book.pages[2]!.objects).toHaveLength(isAdded ? 1 : 0)
      view.close()
    }
  } finally {
    other.kill('SIGKILL')
    await once(other, 'exit')
  }
})

test('the page is only given pictures, by session and fingerprint', async () => {
  const session = await desk().create(createBook(spec))
  const original = jpeg('o', 50)
  const fingerprint = fingerprintOf(original)
  session.photos.put(fingerprint, {
    original,
    preview: Buffer.from('<svg onload="x()"/>'),
    thumbnail: jpeg('t', 5),
  })
  const reply = (path: string) =>
    photoReply(`app://photobook${path}`, (id) => (id === session.id ? session.photos : undefined))
  const shown = reply(`/photos/${session.id}/${fingerprint}/thumbnail`)
  expect(shown?.headers.get('content-type')).toBe('image/jpeg')
  expect(Buffer.from(await shown!.arrayBuffer())).toEqual(jpeg('t', 5))
  for (const path of [
    `/photos/${session.id}/${fingerprint}/original`,
    `/photos/${session.id}/${fingerprint}/preview`,
    `/photos/${session.id}/${'0'.repeat(64)}/thumbnail`,
    `/photos/other/${fingerprint}/thumbnail`,
    '/photos/',
    `/photos/${session.id}/..%2f..%2fsecret/thumbnail`,
  ]) {
    expect(reply(path)?.status).toBe(404)
  }
  expect(reply('/index.html')).toBeUndefined()
})
