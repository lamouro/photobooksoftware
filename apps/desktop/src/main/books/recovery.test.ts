import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { crc32, gunzipSync, gzipSync } from 'node:zlib'
import { type Book, createBook, difference, isBook, type Photo } from '@photobook/core'
import { expect, test, vi } from 'vitest'
import { randomFrom } from '../../../../../packages/core/tests/random-edits.ts'
import {
  pageId,
  photoFrame,
  photoRecord,
  sampleBook,
  spec,
} from '../../../../../packages/core/tests/sample-book.ts'
import { type Desk, design, desk, rename, run } from '../../../tests/books/testing.ts'
import { outdated, pack } from './backups.ts'
import { fingerprintOf } from './photo-store.ts'
import { type BookSession, openBook } from './session.ts'

vi.setConfig({ testTimeout: 60_000 })

const minute = 60 * 1000
const day = 24 * 60 * minute

const flip = (path: string, at: number, bytes: Uint8Array) => {
  const file = openSync(path, 'r+')
  writeSync(file, bytes, 0, bytes.length, at)
  closeSync(file)
}

function withPhoto(session: BookSession, name: string, change: Partial<Photo> = {}): Photo {
  const original = Buffer.alloc(200_000, name)
  const photo = photoRecord(fingerprintOf(original), { name, ...change })
  session.photos.put(photo.fingerprint, { original, thumbnail: Buffer.from(name) })
  run(session, [
    { type: 'putPhotos', photos: [photo] },
    { type: 'addObjects', pageId: pageId(session.book, 5), objects: [photoFrame(photo.id)] },
  ])
  return photo
}

async function backedUp(at: Desk, book = sampleBook()): Promise<BookSession> {
  const session = await at.create(book)
  withPhoto(session, 'Beach.jpg')
  at.clock.now += 11 * minute
  run(session, rename('Backed up'))
  return session
}

test('a backup is taken on opening and every 10 minutes while the book changes', async () => {
  const at = desk()
  const session = await at.create(createBook(spec, { title: 'Start' }))
  const start = at.clock.now
  expect(session.backups()).toMatchObject([{ takenAt: start, pages: 20 }])
  for (let count = 1; count <= 60; count += 1) {
    at.clock.now = start + count * minute * 0.5
    run(session, rename(`Edit ${count}`))
  }
  expect(session.backups().map(({ takenAt }) => (takenAt - start) / minute)).toEqual([
    30, 20, 10, 0,
  ])
  expect(session.backup(start + 10 * minute)?.title).toBe('Edit 20')
  at.clock.now += 60 * minute
  session.close()
  const again = await at.open(session.path)
  expect(again.backups().map(({ takenAt }) => (takenAt - start) / minute)).toEqual([90, 20, 10, 0])
  expect(again.backup(1)).toBeNull()
})

test('the last 10 backups are kept, then one a day for 14 days', () => {
  const now = new Date(2030, 5, 20, 23, 0).getTime()
  const taken = Array.from({ length: 24 * 20 }, (_, hour) => ({
    takenAt: now - hour * 60 * minute,
    changedAt: now - hour * 60 * minute,
    pages: 20,
  }))
  const dropped = new Set(outdated(taken, now))
  const hours = taken.flatMap((backup, hour) => (dropped.has(backup) ? [] : [hour]))
  expect(hours).toEqual([
    ...Array.from({ length: 11 }, (_, hour) => hour),
    ...Array.from({ length: 13 }, (_, index) => (index + 1) * 24),
  ])
})

test('backups are small, sit in the book and beside the settings, and do not look like books', async () => {
  const at = desk()
  const session = await backedUp(at)
  const [folder] = readdirSync(at.settings.backupsFolder)
  const names = readdirSync(join(at.settings.backupsFolder, folder!))
  expect(names.filter((name) => name.endsWith('.backup'))).toHaveLength(session.backups().length)
  expect(names.some((name) => name.endsWith('.pbook') || name.endsWith('.partial'))).toBe(false)
  for (const name of names) {
    expect(statSync(join(at.settings.backupsFolder, folder!, name)).size).toBeLessThan(20_000)
  }
})

test('a restored backup is a new book beside the current one, with its photos', async () => {
  const at = desk()
  const session = await at.create(sampleBook())
  const photo = withPhoto(session, 'Beach.jpg')
  at.clock.now += 11 * minute
  run(session, rename('Then'))
  const [backup] = session.backups()
  run(session, [{ type: 'deletePhotos', photoIds: [photo.id] }, ...rename('Now')])
  const restored = await at.opened(session.restore(backup!.takenAt))
  expect(restored.path).toMatch(/Summer “24” \(backup \d{4}-\d\d-\d\d \d\d\.\d\d\)\.pbook$/)
  expect(dirname(restored.path)).toBe(dirname(session.path))
  expect(design(restored.book)).toEqual(design(session.backup(backup!.takenAt)!))
  expect(restored.book.title).toBe('Then')
  expect(restored.book.id).not.toBe(session.book.id)
  expect(restored.photos.read(photo.fingerprint, 'original')).toHaveLength(200_000)
  expect(session.book.title).toBe('Now')
  expect(run(session, rename('Both open')).saved).toBe(true)
  expect(run(restored, rename('Both open')).saved).toBe(true)
  expect(await session.restore(5)).toEqual({ opened: false, reason: 'damaged' })
})

test('a complete copy holds the photos and is another book', async () => {
  const at = desk()
  const session = await backedUp(at)
  const target = join(at.settings.booksFolder, 'Complete.pbook')
  const reply = await session.saveCompleteCopy(target)
  expect(reply).toMatchObject({ saved: true, name: 'Complete' })
  const copy = await at.open(target)
  expect(design(copy.book)).toEqual(design(session.book))
  expect(copy.book.id).not.toBe(session.book.id)
  expect(copy.photos.keys()).toEqual(session.photos.keys())
  expect(await session.saveCompleteCopy(target)).toEqual({ saved: false, reason: 'failed' })
  expect(await session.saveCompleteCopy(session.path)).toEqual({ saved: false, reason: 'failed' })
  expect(copy.book.title).toBe('Backed up')
})

test('a damaged design opens the newest good backup and leaves the file alone', async () => {
  const at = desk()
  const session = await backedUp(at)
  const backup = session.backups()[0]!
  run(session, rename('Lost title'))
  session.close()
  const bytes = readFileSync(session.path)
  flip(session.path, bytes.lastIndexOf('Lost title'), Buffer.from('Lost TITLE'))
  const damaged = readFileSync(session.path)
  const recovered = await at.open(session.path)
  expect(recovered.path).toBe(session.path.replace('.pbook', ' (recovered).pbook'))
  expect(recovered.recovered).toEqual({ damagedName: 'Summer “24”', backupAt: backup.takenAt })
  expect(recovered.book.title).toBe('Backed up')
  expect(recovered.lostPhotos).not.toContain('Beach.jpg')
  expect(readFileSync(session.path).equals(damaged)).toBe(true)
  expect(existsSync(`${session.path}-lock`)).toBe(false)
})

test('a file that is only rubbish recovers from the app’s own backups and names lost photos', async () => {
  const at = desk()
  const start = createBook(spec, { title: 'Trip' })
  const session = await at.create(start)
  const source = join(at.settings.booksFolder, 'Lake.jpg')
  writeFileSync(source, Buffer.alloc(200_000, 'Lake.jpg'))
  withPhoto(session, 'Beach.jpg', { sourceKind: 'google' })
  const lake = withPhoto(session, 'Lake.jpg', { sourcePath: source })
  at.clock.now += 11 * minute
  run(session, rename('Backed up'))
  session.close()
  writeFileSync(session.path, 'rubbish'.repeat(1000))
  const recovered = await at.open(session.path)
  expect(recovered.book.title).toBe('Backed up')
  expect(recovered.lostPhotos).toEqual(['Beach.jpg'])
  expect(recovered.photos.read(lake.fingerprint, 'original')).toHaveLength(200_000)
})

test('a bad backup is passed over for an older good one', async () => {
  const at = desk()
  const session = await backedUp(at)
  session.close()
  const folder = join(at.settings.backupsFolder, readdirSync(at.settings.backupsFolder)[0]!)
  const newest = readdirSync(folder)
    .filter((name) => name.endsWith('.backup'))
    .toSorted()
    .at(-1)!
  flip(join(folder, newest), 100, Buffer.from('damage'))
  writeFileSync(session.path, '')
  const recovered = await at.open(session.path)
  expect(recovered.book.title).toBe('Summer “24”')
})

test('with no backup left the book is reported as damaged', async () => {
  const at = desk()
  const session = await backedUp(at)
  session.close()
  rmSync(at.settings.backupsFolder, { recursive: true })
  writeFileSync(session.path, 'rubbish')
  expect(await openBook(session.path, at.settings)).toEqual({ opened: false, reason: 'damaged' })
})

test('a book whose tables are all overwritten opens from its backup', async () => {
  const at = desk()
  const session = await backedUp(at)
  const before = session.book
  session.close()
  writeFileSync(session.path, readFileSync(session.path).fill(7, 5000, 40_000))
  const recovered = await at.open(session.path)
  expect(design(recovered.book)).toEqual(design(before))
})

test('damage anywhere either changes nothing or is recovered', async () => {
  const at = desk()
  const session = await backedUp(at)
  const before = session.book
  const beach = Object.values(before.photos).find(({ name }) => name === 'Beach.jpg')!
  session.close()
  const { path } = session
  const good = readFileSync(path)
  const random = randomFrom(11)
  let recoveries = 0
  for (let count = 0; count < 150; count += 1) {
    writeFileSync(path, good)
    if (count % 3 === 0) truncateSync(path, Math.floor(random() * good.length))
    else {
      const bytes = Buffer.from(Array.from({ length: 1 + count * 4 }, () => random() * 256))
      flip(path, Math.floor(random() * (good.length - bytes.length)), bytes)
    }
    const damaged = readFileSync(path)
    const opened = await at.open(path)
    expect(design(opened.book)).toEqual(design(before))
    if (opened.recovered) {
      recoveries += 1
      expect(readFileSync(path).equals(damaged)).toBe(true)
      const isWhole = opened.photos.read(beach.fingerprint, 'original') !== undefined
      expect(opened.lostPhotos.includes('Beach.jpg')).toBe(!isWhole)
    }
    opened.close()
    rmSync(opened.path)
  }
  expect(recoveries).toBeGreaterThan(50)
})

test('a save cut off half way rolls back to the save before it', async () => {
  const at = desk()
  const session = await backedUp(at)
  const before = session.book
  session.close()
  const cut = join(at.settings.booksFolder, 'Cut.pbook')
  const database = new DatabaseSync(session.path)
  database.exec('PRAGMA cache_size = 5; PRAGMA cache_spill = 1; BEGIN IMMEDIATE')
  database.exec("UPDATE pages SET data = data || 'half written'")
  database.exec("UPDATE objects SET data = data || 'half written', parent = parent || 'x'")
  database.exec('CREATE TABLE filler AS SELECT * FROM photo_data; DELETE FROM photo_data')
  copyFileSync(session.path, cut)
  copyFileSync(`${session.path}-journal`, `${cut}-journal`)
  database.exec('ROLLBACK')
  database.close()
  expect(readFileSync(cut).includes('half written')).toBe(true)
  const again = await at.open(cut)
  expect(again.recovered).toBeNull()
  expect(design(again.book)).toEqual(design(before))
  expect(again.book.changedAt).toBe(before.changedAt)
  expect(existsSync(`${cut}-journal`)).toBe(false)
})

function fill(session: BookSession): () => void {
  const { raw } = (
    session as unknown as { attached: { file: { database: { raw: DatabaseSync } } } }
  ).attached.file.database
  raw.exec('PRAGMA max_page_count = 1')
  return () => raw.exec('PRAGMA max_page_count = 1000000')
}

const longNote = (book: Book) => {
  const notes = [{ id: 'long', pageId: pageId(book, 0), text: 'n'.repeat(900_000) }]
  return difference(book, { ...book, notes })
}

test('a full disk loses nothing: the save can be tried again', async () => {
  const at = desk()
  const session = await backedUp(at)
  const before = session.book
  const change = longNote(before)
  const empty = fill(session)
  expect(session.save(change)).toEqual({ saved: false, reason: 'full' })
  expect(session.save(change)).toEqual({ saved: false, reason: 'full' })
  expect(() => session.photos.put('0'.repeat(64), { preview: Buffer.alloc(900_000) })).toThrow(
    'full',
  )
  expect(session.book).toBe(before)
  empty()
  expect(session.save(change).saved).toBe(true)
  session.close()
  const again = await at.open(session.path)
  expect(again.book.notes).toEqual(change.values.notes)
  expect(again.recovered).toBeNull()
})

test('a full disk loses nothing: the book can be saved elsewhere', async () => {
  const at = desk()
  const session = await backedUp(at)
  const old = { path: session.path, book: session.book }
  const change = longNote(session.book)
  fill(session)
  expect(session.save(change).saved).toBe(false)
  const target = join(at.settings.booksFolder, 'Elsewhere.pbook')
  mkdirSync(join(at.settings.booksFolder, 'Folder.pbook'))
  const refused = await session.saveElsewhere(change, join(at.settings.booksFolder, 'Folder.pbook'))
  expect(refused.saved).toBe(false)
  expect(await session.saveElsewhere(change, target)).toMatchObject({
    saved: true,
    name: 'Elsewhere',
  })
  expect(run(session, rename('Goes on')).saved).toBe(true)
  expect(session.photos.keys().length).toBeGreaterThan(0)
  session.close()
  const elsewhere = await at.open(target)
  expect(elsewhere.book).toMatchObject({ title: 'Goes on', notes: change.values.notes })
  expect((await at.open(old.path)).book).toEqual(old.book)
  expect(
    readdirSync(at.settings.booksFolder).filter((name) => /partial|journal/.test(name)),
  ).toEqual([])
})

test('a drive with under 500 MB free is noticed', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  expect(typeof session.hasLowSpace).toBe('boolean')
})

test('an unused day does not remove the last 10 backups', () => {
  const backups = Array.from({ length: 10 }, (_, index) => ({
    takenAt: index * day,
    changedAt: index,
    pages: 20,
  }))
  expect(outdated(backups, 400 * day)).toEqual([])
})

const alter = (path: string, work: (database: DatabaseSync) => void) => {
  const database = new DatabaseSync(path)
  work(database)
  database.close()
}

test('a damaged book is never recovered from another book that had its file name', async () => {
  for (let round = 0; round < 6; round += 1) {
    const at = desk()
    const old = await at.create(createBook(spec, { title: 'Trip', author: 'Deleted' }))
    old.close()
    rmSync(old.path)
    const now = await at.create(createBook(spec, { title: 'Trip', author: 'Current' }))
    now.close()
    writeFileSync(now.path, 'rubbish'.repeat(1000))
    expect((await at.open(now.path)).book.author).toBe('Current')
  }
})

test('the ID in a damaged file decides before its file name does', async () => {
  const at = desk()
  const first = await at.create(createBook(spec, { title: 'Trip', author: 'First' }))
  const second = await at.create(createBook(spec, { title: 'Other', author: 'Second' }))
  first.close()
  second.close()
  copyFileSync(second.path, first.path)
  alter(first.path, (database) => database.exec('DELETE FROM backups; DELETE FROM spec'))
  expect((await at.open(first.path)).book.author).toBe('Second')
})

test('the newest backup is found even after the clock was set back', async () => {
  const at = desk()
  let session = await at.create(sampleBook())
  at.clock.now += 60 * minute
  run(session, rename('Old work'))
  session.close()
  at.clock.now -= 180 * minute
  session = await at.open(session.path)
  for (let count = 1; count <= 12; count += 1) {
    at.clock.now += 11 * minute
    run(session, rename(`Work ${count}`))
  }
  at.clock.now -= 60 * minute
  run(session, rename('Latest'))
  expect(session.backup(session.backups()[0]!.takenAt)?.title).toBe('Latest')
  session.close()
  writeFileSync(session.path, 'rubbish'.repeat(1000))
  expect((await at.open(session.path)).book.title).toBe('Latest')
})

test('a restored book that is damaged comes back as it was restored', async () => {
  const at = desk()
  const session = await at.create(sampleBook())
  const [first] = session.backups()
  at.clock.now += 11 * minute
  run(session, rename('Later'))
  const restored = await at.opened(session.restore(first!.takenAt))
  restored.close()
  alter(restored.path, (database) => database.exec("UPDATE meta SET crc = 0 WHERE id = 'title'"))
  expect((await at.open(restored.path)).book.title).toBe('Summer “24”')
})

test('a book with a date that cannot be read is damaged', async () => {
  const at = desk()
  const session = await backedUp(at)
  session.close()
  for (const date of ['some day', '-000001-01-01T00:00:00.000Z', '2026-01-01']) {
    expect(isBook({ ...session.book, changedAt: date })).toBe(false)
  }
  const data = '"some day"'
  alter(session.path, (database) =>
    database
      .prepare("UPDATE meta SET data = ?, crc = ? WHERE id = 'changedAt'")
      .run(data, crc32(JSON.stringify(['changedAt', '', 0, data]))),
  )
  const opened = await at.open(session.path)
  expect(opened.recovered).not.toBeNull()
  expect(run(opened, rename('Goes on')).saved).toBe(true)
})

test('the last possible date still saves', async () => {
  const at = desk()
  const changedAt = new Date(8_640_000_000_000_000).toISOString()
  const session = await at.create({ ...sampleBook(), changedAt })
  expect(run(session, rename('Goes on')).saved).toBe(true)
  session.close()
  const again = await at.open(session.path)
  expect(again).toMatchObject({ recovered: null, book: { title: 'Goes on' } })
})

test('a packed backup that would fill the memory is passed over', async () => {
  const at = desk()
  const session = await at.create(sampleBook())
  const padding = ' '.repeat(70 * 1024 * 1024)
  const book = { ...session.book, title: 'Too big' }
  const text = gunzipSync(pack(1, book)).toString()
  session.close()
  alter(session.path, (database) => {
    database.prepare('UPDATE backups SET data = ?').run(gzipSync(padding + text))
    database.exec("UPDATE meta SET crc = 0 WHERE id = 'title'")
  })
  expect((await at.open(session.path)).book.title).toBe('Summer “24”')
})

test('a photo stored while the book is saved elsewhere goes along', async () => {
  const at = desk()
  const session = await at.create(createBook(spec))
  withPhoto(session, 'one', { sourceKind: 'google' })
  const original = Buffer.alloc(300_000, 'late')
  const late = photoRecord(fingerprintOf(original), { sourceKind: 'google' })
  const target = join(at.settings.booksFolder, 'New.pbook')
  const moving = session.saveElsewhere(difference(session.book, session.book), target)
  session.photos.put(late.fingerprint, { original })
  expect((await moving).saved).toBe(true)
  expect(session.path).toBe(target)
  expect(run(session, [{ type: 'putPhotos', photos: [late] }]).saved).toBe(true)
  expect(session.photos.read(late.fingerprint, 'original')).toEqual(original)
})

test('a damaged original is reported missing and replaced by a good copy', async () => {
  const at = desk()
  let session = await at.create(createBook(spec))
  const sourcePath = join(at.settings.booksFolder, 'Beach.jpg')
  writeFileSync(sourcePath, Buffer.alloc(200_000, 'Beach.jpg'))
  const photo = withPhoto(session, 'Beach.jpg', { sourcePath })
  const damage = async () => {
    session.close()
    alter(session.path, (database) =>
      database.exec(
        "UPDATE photo_data SET bytes = zeroblob(length(bytes)) WHERE kind = 'original'",
      ),
    )
    session = await at.open(session.path)
  }
  const isWhole = () => session.photos.read(photo.fingerprint, 'original') !== undefined
  await damage()
  await session.checking
  expect(session.originalsMissing().map(({ id }) => id)).toEqual([photo.id])
  expect(await session.storeOriginal(photo.id)).toBe(true)
  expect(session.originalsMissing()).toEqual([])
  expect(isWhole()).toBe(true)
  await damage()
  session.photos.put(photo.fingerprint, { original: readFileSync(sourcePath) })
  expect(isWhole()).toBe(true)
})
