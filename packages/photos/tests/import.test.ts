import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  type ImportedPhoto,
  type ImportOptions,
  importPhotos,
  type ImportProgress,
  type ImportResult,
} from '../src/index.ts'
import { box, degreesOf, rawFile, tiffBlock } from './files.ts'
import { mixedCounts, mixedReasons, writeMixedFolder } from './mixed-folder.ts'

vi.setConfig({ testTimeout: 60_000 })

let folder = ''
let library: Map<string, ImportedPhoto>

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'photos-'))
  library = new Map()
})
afterEach(() => rmSync(folder, { recursive: true, maxRetries: 5 }))

const worker = new URL('../src/worker.ts', import.meta.url)
const run = (paths: string[], options: Partial<ImportOptions> = {}) =>
  importPhotos(paths, {
    worker,
    has: (fingerprint) => library.has(fingerprint),
    add: (photo) => library.set(photo.photo.fingerprint, photo),
    ...options,
  })

const write = (name: string, bytes: Buffer | string) => {
  writeFileSync(join(folder, name), bytes)
  return join(folder, name)
}
const solid = (width: number, height: number, background = '#a53') =>
  sharp({ create: { width, height, channels: 3, background } })
const jpeg = (background?: string) => solid(400, 300, background).jpeg().toBuffer()
const named = (name: string) => [...library.values()].find(({ photo }) => photo.name === name)
const reasons = ({ outcomes }: ImportResult) => {
  const found: Record<string, number> = {}
  for (const outcome of outcomes) {
    if (outcome.kind === 'skipped') found[outcome.reason] = (found[outcome.reason] ?? 0) + 1
  }
  return found
}
const fakeWorker = (body: string) =>
  write(
    'worker.mjs',
    `import { parentPort } from 'node:worker_threads'
parentPort.on('message', (request) => { ${body} })`,
  )

test(
  '500 mixed files give exact counts and reasons while the caller stays free',
  { retry: 2, timeout: 120_000 },
  async () => {
    await writeMixedFolder(folder)
    const delay = monitorEventLoopDelay({ resolution: 5 })
    const progress: ImportProgress[] = []
    delay.enable()
    const result = await run([folder], { onProgress: (step) => progress.push(step) })
    delay.disable()
    expect(result.outcomes).toHaveLength(500)
    expect(result.counts).toEqual(mixedCounts)
    expect(reasons(result)).toEqual(mixedReasons)
    expect(library.size).toBe(mixedCounts.added)
    expect(delay.percentile(99) / 1e6).toBeLessThan(50)
    expect(progress.at(-1)).toEqual({ done: 500, total: 500, name: '', waiting: false })
    expect(progress.map(({ done }) => done)).toEqual(
      progress.map(({ done }) => done).toSorted((a, b) => a - b),
    )
    expect(progress[0]?.name).not.toBe('')

    const again = await run([folder])
    expect(again.counts).toEqual({ ...mixedCounts, added: 0, duplicate: 440 })
  },
)

test('an added photo carries its record, untouched original, preview and thumbnail', async () => {
  const bytes = await solid(3000, 2000)
    .withMetadata({ orientation: 6 })
    .withIccProfile('p3')
    .withExif({
      IFD2: { DateTimeOriginal: '2023:05:01 12:33:44', OffsetTimeOriginal: '+02:00' },
      IFD3: {
        GPSLatitudeRef: 'S',
        GPSLatitude: '51/1 30/1 0/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '7/1 15/1 0/1',
      },
    })
    .jpeg()
    .toBuffer()
  const path = write('beach 1.jpg', bytes)
  const { outcomes } = await run([path])
  const added = named('beach 1.jpg')
  const fingerprint = createHash('sha256').update(bytes).digest('hex')
  expect(added?.photo).toEqual({
    id: expect.stringMatching(/^[\da-f-]{36}$/),
    fingerprint,
    name: 'beach 1.jpg',
    sourceKind: 'file',
    sourcePath: path,
    width: 2000,
    height: 3000,
    takenAt: '2023-05-01T12:33:44+02:00',
    dateFrom: 'photo',
    location: { latitude: -51.5, longitude: 7.25 },
    caption: '',
    rating: 0,
    favorite: false,
    hidden: false,
    analysis: null,
  })
  expect(outcomes).toEqual([{ path, kind: 'added', photoId: added?.photo.id, fingerprint }])
  expect(Buffer.from(added?.original ?? []).equals(bytes)).toBe(true)
  const preview = await sharp(added?.preview).metadata()
  expect([preview.width, preview.height, preview.space]).toEqual([1067, 1600, 'srgb'])
  expect([preview.exif, preview.icc]).toEqual([undefined, undefined])
  const { data } = await sharp(added?.preview).raw().toBuffer({ resolveWithObject: true })
  expect([...data.subarray(0, 3)]).toEqual([170, 85, 51].map((value) => expect.closeTo(value, -1)))
  const thumbnail = await sharp(added?.thumbnail).metadata()
  expect([thumbnail.width, thumbnail.height]).toEqual([213, 320])
})

test('star ratings and captions stored in a photo are kept', async () => {
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmp:Rating="4"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">A day out</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta>`
  for (const format of ['jpeg', 'png', 'webp', 'tiff'] as const) {
    write(`rated.${format}`, await solid(300, 300).withXmp(xmp).toFormat(format).toBuffer())
  }
  await run([folder])
  expect(library.size).toBe(4)
  for (const { photo } of library.values())
    expect(photo).toMatchObject({ rating: 4, caption: 'A day out' })
})

test('codes in a stored caption become the characters they stand for', async () => {
  const text = 'Mum &amp; Dad &lt;3 &#233;&#xE9; &amp;lt; &#x999999;'
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">${text}</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta>`
  write('a.jpg', await solid(300, 300).withXmp(xmp).jpeg().toBuffer())
  await run([folder])
  expect(named('a.jpg')?.photo.caption).toBe('Mum & Dad <3 éé &lt; &#x999999;')
})

const datedHeic = readFileSync(join(import.meta.dirname, '../samples/dated.heic'))
const withBrands = (brands: string) => {
  const head = box('ftyp', Buffer.from(brands, 'latin1'))
  const bytes = Buffer.concat([head, datedHeic.subarray(28)])
  const table = bytes.indexOf('iloc') + 12
  for (const item of [table, table + 18]) {
    bytes.writeUInt32BE(bytes.readUInt32BE(item + 4) + head.length - 28, item + 4)
  }
  return bytes
}

test('HEIC files of every brand keep their date', async () => {
  write('phone.heic', datedHeic)
  write('camera.hif', withBrands('heix\0\0\0\0mif1heixmiaf'))
  write('many brands.heic', withBrands('heic\0\0\0\0mif1MiHAMiHBheixMiHEMiPrmiafheictmap'))
  await run([folder])
  expect(library.size).toBe(3)
  for (const { photo } of library.values()) {
    expect(photo).toMatchObject({ takenAt: '2019-05-06T07:08:09+02:00', dateFrom: 'photo' })
  }
})

test('a CR3 file keeps its date and place', async () => {
  const cr3 = Buffer.concat([
    box('ftyp', Buffer.from('crx \0\0\0\u0001crx isom', 'latin1')),
    box(
      'moov',
      box('CMT1', rawFile(Buffer.alloc(0), 1)),
      box('CMT2', tiffBlock([[0x9003, 2, Buffer.from('2019:05:06 07:08:09\0')]])),
      box(
        'CMT4',
        tiffBlock([
          [1, 2, Buffer.from('S\0\0\0')],
          [2, 5, degreesOf(51, 30)],
          [3, 2, Buffer.from('E\0\0\0')],
          [4, 5, degreesOf(7, 15)],
        ]),
      ),
    ),
    box('mdat', await solid(1800, 1200).jpeg().toBuffer()),
  ])
  write('IMG_0001.CR3', cr3)
  await run([folder])
  expect(named('IMG_0001.CR3')?.photo).toMatchObject({
    takenAt: '2019-05-06T07:08:09',
    dateFrom: 'photo',
    location: { latitude: -51.5, longitude: 7.25 },
  })
})

const sideFile = (timestamp: string) => JSON.stringify({ photoTakenTime: { timestamp } })

test('a numbered side file belongs to the photo with that number', async () => {
  write('IMG_1.jpg', await jpeg('#111'))
  write('IMG_1(1).jpg', await jpeg('#222'))
  write('IMG_2(1).jpg', await jpeg('#333'))
  write('IMG_3.jpg', await jpeg('#444'))
  write('IMG_1.jpg.supplemental-metadata.json', sideFile('1000000000'))
  write('IMG_1.jpg.supplemental-metadata(1).json', sideFile('1500000000'))
  write('IMG_2.jpg(1).json', sideFile('1500000000'))
  write('IMG_3.jpg.json', sideFile('0'))
  await run([folder])
  const dates = ['IMG_1.jpg', 'IMG_1(1).jpg', 'IMG_2(1).jpg', 'IMG_3.jpg'].map(
    (name) => named(name)?.photo.takenAt,
  )
  expect(dates).toEqual([
    '2001-09-09T01:46:40Z',
    '2017-07-14T02:40:00Z',
    '2017-07-14T02:40:00Z',
    '1970-01-01T00:00:00Z',
  ])
})

test('a linked folder inside a chosen folder is listed with its reason', async () => {
  const chosen = join(folder, 'chosen')
  mkdirSync(chosen)
  mkdirSync(join(folder, 'elsewhere'))
  write('elsewhere/a.jpg', await jpeg('#111'))
  write('chosen/b.jpg', await jpeg('#222'))
  symlinkSync(join(folder, 'elsewhere'), join(chosen, 'album'), 'junction')
  const result = await run([chosen])
  expect(result.counts).toEqual({ added: 1, duplicate: 0, skipped: 1, cancelled: 0 })
  expect(reasons(result)).toEqual({ link: 1 })
  expect(result.outcomes[0]?.path).toBe(join(chosen, 'album'))
})

test('pictures and files that would not fit in memory are refused before they are decoded', async () => {
  const wide = Buffer.from(datedHeic)
  wide.writeUInt32BE(16320, wide.indexOf('ispe') + 8)
  wide.writeUInt32BE(12240, wide.indexOf('ispe') + 12)
  write('wide.heic', wide)
  truncateSync(write('long.heic', datedHeic), 600_000_000)
  truncateSync(write('long.jpg', await jpeg()), 1_100_000_000)
  write('good.jpg', await jpeg())
  const result = await run([folder])
  expect(reasons(result)).toEqual({ 'too-large': 3 })
  expect(result.counts.added).toBe(1)
})

test('the date comes from the photo, then the side file, then the name, then the file', async () => {
  const dated = await solid(300, 300)
    .withExif({ IFD2: { DateTimeOriginal: '2001:01:01 01:01:01' } })
    .jpeg()
    .toBuffer()
  const side = JSON.stringify({ photoTakenTime: { timestamp: '1000000000' } })
  write('IMG_20050505_050505 photo.jpg', dated)
  write('IMG_20050505_050505 photo.jpg.json', side)
  write('IMG_20050505_050505 side.jpg', await jpeg('#111'))
  write('IMG_20050505_050505 side.jpg.supplemental-meta.json', side)
  write('IMG_20050505_050505 broken side.jpg', await jpeg('#222'))
  write('IMG_20050505_050505 broken side.jpg.json', '{')
  const plain = write('plain.jpg', await jpeg('#333'))
  utimesSync(plain, 1.1e9, 1.1e9)
  write('album.json', '{}')
  const result = await run([folder])
  expect(result.counts).toEqual({ added: 4, duplicate: 0, skipped: 1, cancelled: 0 })
  const dates = [...library.values()].map(({ photo }) => [
    photo.name,
    photo.dateFrom,
    photo.takenAt,
  ])
  expect(dates.toSorted(([a], [b]) => `${a}`.localeCompare(`${b}`))).toEqual([
    ['IMG_20050505_050505 broken side.jpg', 'filename', '2005-05-05T05:05:05'],
    ['IMG_20050505_050505 photo.jpg', 'photo', '2001-01-01T01:01:01'],
    ['IMG_20050505_050505 side.jpg', 'sidecar', '2001-09-09T01:46:40Z'],
    ['plain.jpg', 'file', '2004-11-09T11:33:20.000Z'],
  ])
})

test('files and folders can be added together, and one listed twice counts once', async () => {
  mkdirSync(join(folder, 'inner/deeper'), { recursive: true })
  const one = write('one.jpg', await jpeg('#111'))
  write('inner/two.jpg', await jpeg('#222'))
  write('inner/deeper/three.jpg', await jpeg('#333'))
  const missing = join(folder, 'missing.jpg')
  const result = await run([one, one, join(folder, 'inner'), missing])
  expect(result.outcomes.map(({ path, kind }) => [basename(path), kind])).toEqual([
    ['one.jpg', 'added'],
    ['three.jpg', 'added'],
    ['two.jpg', 'added'],
    ['missing.jpg', 'skipped'],
  ])
  expect(reasons(result)).toEqual({ unreadable: 1 })
})

test('sizes at the edges: over 75 megapixels, under 200 pixels, and exactly 200', async () => {
  write('huge.png', await solid(10_000, 8000).png({ compressionLevel: 1 }).toBuffer())
  write('small.png', await solid(1000, 199).png().toBuffer())
  write('enough.png', await solid(1000, 200).png().toBuffer())
  expect((await run([folder])).counts.added).toBe(3)
  expect(named('huge.png')?.photo).toMatchObject({ width: 10_000, height: 8000 })
  expect(named('huge.png')?.tooSmallToPrint).toBe(false)
  expect(named('small.png')?.tooSmallToPrint).toBe(true)
  expect(named('enough.png')?.tooSmallToPrint).toBe(false)
  expect((await sharp(named('small.png')?.preview).metadata()).width).toBe(1000)
})

test('see-through pictures keep their see-through parts in the preview', async () => {
  write('logo.png', await solid(300, 300).ensureAlpha(0.5).png().toBuffer())
  await run([folder])
  expect((await sharp(named('logo.png')?.preview).metadata()).hasAlpha).toBe(true)
  expect((await sharp(named('logo.png')?.thumbnail).metadata()).hasAlpha).toBe(true)
})

test('cancel keeps what has finished and leaves the rest', async () => {
  for (let n = 0; n < 40; n++)
    write(
      `${n}.png`,
      await solid(400, 300 + n)
        .png()
        .toBuffer(),
    )
  const cancel = new AbortController()
  const result = await run([folder], {
    signal: cancel.signal,
    add: (photo) => {
      library.set(photo.photo.fingerprint, photo)
      if (library.size === 5) cancel.abort()
    },
  })
  expect(reasons(result)).toEqual({})
  expect(result.counts.added).toBe(library.size)
  expect(library.size).toBeLessThan(10)
  expect(result.counts.cancelled).toBe(40 - library.size)
  expect((await run([folder])).counts).toEqual({
    added: result.counts.cancelled,
    duplicate: result.counts.added,
    skipped: 0,
    cancelled: 0,
  })
})

test('a file that is only in the cloud shows as waiting', async () => {
  const cloud = write('cloud.jpg', '')
  truncateSync(cloud, 5_000_000)
  const near = write('near.jpg', await jpeg())
  const seen: ImportProgress[] = []
  await run([cloud], { onProgress: (step) => seen.push(step) })
  await run([near], { onProgress: (step) => seen.push(step) })
  expect(seen.find(({ name }) => name === 'near.jpg')?.waiting).toBe(false)
  if (process.platform !== 'win32') {
    expect(seen.find(({ name }) => name === 'cloud.jpg')?.waiting).toBe(true)
  }
})

test('a worker that dies or hangs loses only its own file', async () => {
  write('a.jpg', 'a')
  write('b.jpg', 'b')
  const found = `if (request !== 'go') return parentPort.postMessage({ kind: 'found', fingerprint: request.name, memory: 9e12 });`
  const broken = [`${found} process.exit(3)`, `${found} throw new Error('no')`, found]
  for (const body of broken) {
    const paths = [join(folder, 'a.jpg'), join(folder, 'b.jpg')]
    const result = await run(paths, { worker: fakeWorker(body), timeLimit: 300 })
    expect(reasons(result)).toEqual({ damaged: 2 })
  }
  const dead = await run([join(folder, 'a.jpg')], { worker: fakeWorker('process.exit(3)') })
  expect(reasons(dead)).toEqual({ damaged: 1 })
})

test('a file that hangs while it is being read loses only itself', async () => {
  const paths = [write('a.jpg', 'a'), write('b.jpg', 'b')]
  const result = await run(paths, { worker: fakeWorker(''), timeLimit: 300 })
  expect(reasons(result)).toEqual({ damaged: 2 })
})

test('a failure to store stops the import and reaches the caller', async () => {
  for (let n = 0; n < 9; n++)
    write(
      `${n}.png`,
      await solid(400, 300 + n)
        .png()
        .toBuffer(),
    )
  const full = run([folder], { add: () => Promise.reject(new Error('The disk is full')) })
  await expect(full).rejects.toThrow('The disk is full')
})

test('photos from elsewhere keep no path', async () => {
  const path = write('picked.jpg', readFileSync(write('x.jpg', await jpeg())))
  await run([path], { sourceKind: 'google' })
  expect(named('picked.jpg')?.photo).toMatchObject({ sourceKind: 'google', sourcePath: null })
})
