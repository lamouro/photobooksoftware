import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { type ImportedPhoto, type ImportOptions, importPhotos } from '../src/index.ts'
import { movie } from './files.ts'
import { writeZip } from './zips.ts'

let folder = ''
let unpackIn = ''
let photos: ImportedPhoto[] = []

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'download-'))
  unpackIn = join(folder, 'unpacked')
  photos = []
})
afterEach(() => rmSync(folder, { recursive: true, maxRetries: 5 }))

const run = (paths: string[], options: Partial<ImportOptions> = {}) =>
  importPhotos(paths, {
    worker: new URL('../src/worker.ts', import.meta.url),
    has: () => false,
    add: (photo) => photos.push(photo),
    unpackIn,
    ...options,
  })
const picture = (shade: number) =>
  sharp({
    create: { width: 60, height: 40, channels: 3, background: { r: shade * 20, g: 90, b: 9 } },
  })
    .jpeg()
    .toBuffer()
const side = (timestamp: number, title: string, description = '') =>
  JSON.stringify({ title, description, photoTakenTime: { timestamp: `${timestamp}` } })
const zip = (name: string, files: Record<string, Buffer | string>) =>
  writeZip(join(folder, name), files)

type Result = Awaited<ReturnType<typeof run>>
const albumsIn = ({ outcomes }: Result) => {
  const nameOf = new Map(photos.map(({ photo }) => [photo.fingerprint, photo.name]))
  const albums: Record<string, string[]> = {}
  for (const outcome of outcomes) {
    if (!outcome.album || !('fingerprint' in outcome)) continue
    ;(albums[outcome.album] ??= []).push(nameOf.get(outcome.fingerprint) ?? '')
  }
  return albums
}
const facts = () =>
  Object.fromEntries(
    photos.map(({ photo }) => [photo.name, [photo.takenAt, photo.dateFrom, photo.caption]]),
  )
const skipped = ({ outcomes }: Result) =>
  outcomes.flatMap((each) => (each.kind === 'skipped' ? [[basename(each.path), each.reason]] : []))

const [beach, dunes, boat, long] = [1, 2, 3, 4]
const google = 'Takeout/Google Photos'
const longName = `${'a very long name for one photo '.repeat(2)}.jpg`

async function parts(): Promise<Record<string, Buffer | string>[]> {
  return [
    {
      'Takeout/archive_browser.html': '<html></html>',
      [`${google}/Photos from 2009/IMG_1.jpg`]: await picture(beach),
      [`${google}/Photos from 2009/IMG_1(1).jpg`]: await picture(dunes),
      [`${google}/Photos from 2009/IMG_1.jpg.supplemental-metadata(1).json`]: side(
        1234567890,
        'IMG_1.jpg',
        'The dunes',
      ),
      [`${google}/Photos from 2009/clip.mp4`]: movie,
      [`${google}/Photos from 2009/clip.mp4.supplemental-metadata.json`]: side(1, 'clip.mp4'),
      [`${google}/Summer _ sea/IMG_1.jpg`]: await picture(beach),
      [`${google}/Boats/boat-edited.jpg`]: await picture(boat),
    },
    {
      [`${google}/Photos from 2009/IMG_1.jpg.supplemental-metadata.json`]: side(
        1111111111,
        'IMG_1.jpg',
        'First day',
      ),
      [`${google}/Summer _ sea/metadata.json`]: JSON.stringify({ title: 'Summer / sea' }),
      [`${google}/Boats/boat.jpg.json`]: side(1222222222, 'boat.jpg'),
      [`${google}/Boats/boat.jpg`]: await picture(boat + 5),
      [`${google}/Boats/${longName}`]: await picture(long),
      [`${google}/Boats/${longName.slice(0, 46)}.json`]: side(1333333333, longName),
    },
  ]
}

function check(result: Result, sourceKind: 'google' | 'file'): void {
  expect(result.counts).toEqual({ added: 5, duplicate: 1, skipped: 1, cancelled: 0 })
  expect(skipped(result)).toEqual([['clip.mp4', 'video']])
  const albums = albumsIn(result)
  expect(Object.keys(albums).toSorted()).toEqual(['Boats', 'Summer / sea'])
  expect(albums['Summer / sea']).toEqual(['IMG_1.jpg'])
  expect(albums.Boats?.toSorted()).toEqual([longName, 'boat-edited.jpg', 'boat.jpg'])
  expect(facts()).toEqual({
    'IMG_1.jpg': ['2005-03-18T01:58:31Z', 'sidecar', 'First day'],
    'IMG_1(1).jpg': ['2009-02-13T23:31:30Z', 'sidecar', 'The dunes'],
    'boat.jpg': ['2008-09-24T02:10:22Z', 'sidecar', ''],
    'boat-edited.jpg': ['2008-09-24T02:10:22Z', 'sidecar', ''],
    [longName]: ['2012-04-02T02:22:13Z', 'sidecar', ''],
  })
  for (const { photo } of photos) {
    expect(photo.sourceKind).toBe(sourceKind)
    expect(photo.sourcePath === null).toBe(sourceKind === 'google')
  }
}

test.each([
  ['takeout-20260102T030405Z-001.zip', 'takeout-20260102T030405Z-002.zip'],
  ['takeout-20260102T030405Z-7-001.zip', 'takeout-20260102T030405Z-7-002 (1).zip'],
])('a download in parts keeps albums, dates and descriptions: %s', async (first, second) => {
  const [one = {}, two = {}] = await parts()
  const paths = [await zip(first, one), await zip(second, two)]
  check(await run(paths, { keepDuplicates: true }), 'google')
  expect(readdirSync(unpackIn)).toEqual([])
})

test('zip parts inside a dropped folder and parts already unpacked work the same', async () => {
  const [one = {}, two = {}] = await parts()
  await zip('downloads/takeout-20260102T030405Z-001.zip', one)
  await zip('downloads/takeout-20260102T030405Z-002.zip', two)
  check(await run([join(folder, 'downloads')]), 'google')
  photos = []
  for (const [index, files] of [one, two].entries()) {
    for (const [name, content] of Object.entries(files)) {
      const path = join(folder, 'open', `takeout-20260102T030405Z-00${index + 1}`, name)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, content)
    }
  }
  check(await run([join(folder, 'open')]), 'file')
})

test('an album downloaded as a zip takes its name, and a loose selection has none', async () => {
  const trip = await zip('Trip-20260102T030405Z-001.zip', { 'a.jpg': await picture(1) })
  const more = await zip('Trip-20260102T030405Z-002.zip', { 'a.jpg': await picture(2) })
  const loose = await zip('Photos-001.zip', { 'c.jpg': await picture(3) })
  const inner = await zip('any.zip', { 'Lake/d.jpg': await picture(4) })
  const result = await run([trip, more, loose, inner])
  expect(result.counts.added).toBe(4)
  expect(albumsIn(result)).toEqual({ Trip: ['a.jpg', 'a.jpg'], Lake: ['d.jpg'] })
})

test('photos already in the book are duplicates, or added again when that is chosen', async () => {
  const path = await zip('Trip.zip', { 'a.jpg': await picture(1), 'b/a.jpg': await picture(1) })
  expect((await run([path], { has: () => true })).counts).toMatchObject({ added: 0, duplicate: 2 })
  expect((await run([path], { has: () => true, keepDuplicates: true })).counts).toMatchObject({
    added: 1,
    duplicate: 1,
  })
})

test('a zip that would write outside its folder is refused whole', async () => {
  const good = await zip('good.zip', { 'a.jpg': await picture(1) })
  const names = ['../../escaped.jpg', '/escaped/ab.jpg', 'C:/escaped/a.jpg', '..\\..\\escaped.jpg']
  const bad: string[] = []
  for (const [index, name] of names.entries()) {
    const harmless = 'x'.repeat(name.length)
    const path = await zip(`bad ${index}.zip`, { 'b.jpg': await picture(2), [harmless]: 'x' })
    const bytes = readFileSync(path)
    for (let at = bytes.indexOf(harmless); at >= 0; at = bytes.indexOf(harmless, at + 1))
      bytes.write(name, at, 'latin1')
    writeFileSync(path, bytes)
    bad.push(path)
  }
  const before = readdirSync(folder).toSorted()
  const result = await run([...bad, good])
  expect(skipped(result)).toEqual(bad.map((path) => [basename(path), 'unsafe']))
  expect(result.counts.added).toBe(1)
  expect(readdirSync(folder).toSorted()).toEqual([...before, 'unpacked'].toSorted())
  expect(existsSync('/escaped')).toBe(false)
})

test('zips that unpack to far more than they hold are refused before anything is written', async () => {
  const path = await zip('bomb.zip', { 'a.jpg': Buffer.alloc(3_000_000), 'b.jpg': 'x' })
  const lying = readFileSync(path)
  const entry = lying.indexOf(Buffer.from('504b0102', 'hex'))
  const huge = Buffer.from(lying)
  huge.writeUInt32LE(4_000_000_000, entry + 24)
  writeFileSync(path, huge)
  const small = Buffer.from(lying)
  small.writeUInt32LE(10, entry + 24)
  const liar = join(folder, 'liar.zip')
  writeFileSync(liar, small)
  const overlapping = Buffer.from(lying)
  overlapping.writeUInt32LE(lying.length + 1, entry + 20)
  const overlap = join(folder, 'overlap.zip')
  writeFileSync(overlap, overlapping)
  expect(skipped(await run([path, liar, overlap]))).toEqual([
    ['bomb.zip', 'unsafe'],
    ['a.jpg', 'damaged'],
    ['overlap.zip', 'unsafe'],
    ['b.jpg', 'not-a-photo'],
  ])
})

test('damaged zips and entries are listed, and the rest is added', async () => {
  const path = await zip('Trip.zip', { 'a.jpg': await picture(1), 'b.jpg': await picture(2) })
  const bytes = readFileSync(path)
  const at = bytes.indexOf('b.jpg') + 40
  bytes.writeUInt8(bytes.readUInt8(at) ^ 0xff, at)
  writeFileSync(path, bytes)
  const cut = join(folder, 'cut.zip')
  writeFileSync(cut, bytes.subarray(0, 100))
  const result = await run([path, cut, join(folder, 'gone.zip')])
  expect(result.counts.added).toBe(1)
  expect(skipped(result)).toEqual([
    ['b.jpg', 'damaged'],
    ['cut.zip', 'damaged'],
    ['gone.zip', 'unreadable'],
  ])
})

test('names Windows cannot hold, repeated names and odd letters are kept apart', async () => {
  const first = await zip('Trip.zip', {
    'a b: c?.jpg': await picture(1),
    'con.jpg': await picture(2),
    'end. /c.jpg': await picture(3),
    'Zoë 🏖/d.jpg': await picture(4),
  })
  const second = await zip('again/Trip.zip', { 'a b: c?.jpg': await picture(5) })
  const result = await run([first, second])
  expect(result.counts.added).toBe(5)
  expect(albumsIn(result)).toMatchObject({
    Trip: ['_con.jpg', 'a b_ c_.jpg', 'a b_ c_.jpg'],
    'Zoë 🏖': ['d.jpg'],
  })
})

test('photos with the same long name each get their own date', async () => {
  const start = 'Backyard_ceremony_wedding_photography_xxxxxxx_magnolia'
  const title = `${start}studios.jpg`
  const place = `${google}/Photos from 2009`
  const [name, sideName] = [start.slice(0, 47), start.slice(0, 46)]
  const path = await zip('takeout-20260102T030405Z-001.zip', {
    [`${place}/${name}.jpg`]: await picture(1),
    [`${place}/${name}(1).jpg`]: await picture(2),
    [`${place}/${name}(2).jpg`]: await picture(3),
    [`${place}/${sideName}.json`]: side(1111111111, title),
    [`${place}/${sideName}(1).json`]: side(1234567890, title),
    [`${place}/${sideName}(2).json`]: side(1222222222, title),
  })
  await run([path])
  expect(Object.fromEntries(photos.map(({ photo }) => [photo.name, photo.takenAt]))).toEqual({
    [`${name}.jpg`]: '2005-03-18T01:58:31Z',
    [`${name}(1).jpg`]: '2009-02-13T23:31:30Z',
    [`${name}(2).jpg`]: '2008-09-24T02:10:22Z',
  })
})

test('cancelling while unpacking adds nothing and leaves nothing behind', async () => {
  const path = await zip('Trip.zip', { 'a.jpg': await picture(1), 'b.jpg': await picture(2) })
  const controller = new AbortController()
  const steps: string[] = []
  const result = await run([path], {
    signal: controller.signal,
    onProgress: ({ name, unpacking }) => {
      steps.push(`${name} ${unpacking}`)
      controller.abort()
    },
  })
  expect(steps).toEqual(['Trip.zip true'])
  expect(result.counts).toEqual({ added: 0, duplicate: 0, skipped: 0, cancelled: 1 })
  expect(photos).toEqual([])
  expect(readdirSync(unpackIn)).toEqual([])
})
