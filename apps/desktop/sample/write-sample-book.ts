import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import {
  applyCommands,
  type Book,
  type Change,
  createBook,
  difference,
  includedProfiles,
  makeSpec,
  newId,
  type Photo,
  spineEstimate,
} from '@photobook/core'
import { applyLayout, draftBook, layouts, themes, usualChoices } from '@photobook/layouts'
import { acceptWarning, checkBook, describeBook } from '@photobook/render/check'
import { Fonts } from '@photobook/text'
import photos from './photos.json' with { type: 'json' }
import { BookSession, createBookFile } from '../src/main/books/session.ts'
import { analyseBook } from '../src/main/photos/analysing.ts'
import { importInto } from '../src/main/photos/importing.ts'

const mirror = 'https://raw.githubusercontent.com/gudoshnikovn/libphash-site-corpus/HEAD/photos'
const worker = resolve('dist/app/photos/worker.js')
const folder = mkdtempSync(join(tmpdir(), 'sample-book-'))
const { signal } = new AbortController()

async function download({ name, sha256 }: (typeof photos)[number]): Promise<string> {
  const reply = await fetch(`${mirror}/${sha256}.jpg`)
  const bytes = new Uint8Array(await reply.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error(`${name} is not the listed photo`)
  }
  const path = join(folder, `${name}.jpg`)
  writeFileSync(path, await sharp(bytes).jpeg({ quality: 74, mozjpeg: true }).toBuffer())
  return path
}

const pages = 24
const [, printShop] = includedProfiles
const spec = makeSpec({
  size: '7x7',
  cover: 'softcover',
  paper: 'standard',
  profile: { ...printShop!, id: newId(), name: 'Sample numbers' },
})
const { top, bottom, outside, inside } = spec.profile.bleed
const spineWidth = spineEstimate(spec, pages)
Object.assign(spec.profile, {
  exportedPage: {
    width: spec.trim.width + inside + outside,
    height: spec.trim.height + top + bottom,
  },
  exportedCover: {
    width: 2 * (spec.trim.width + outside) + spineWidth,
    height: spec.trim.height + top + bottom,
  },
  spineWidth,
  enteredFor: { pages, paper: spec.paper },
})

const paths = await Promise.all(photos.map(download))
const session = await createBookFile(createBook(spec, { title: 'A year outside' }), {
  booksFolder: folder,
  backupsFolder: join(folder, 'backups'),
  version: '0.0.0',
})
if (!(session instanceof BookSession)) throw new Error('The book was not created')

const save = (change: Change) => {
  const reply = session.save(change)
  if (!reply.saved) throw new Error(`Not saved: ${reply.reason}`)
}
const saveAll = (change: (book: Book) => Book) =>
  save(difference(session.book, change(session.book)))
const putPhotos = (added: Photo[]) =>
  saveAll((book) => applyCommands(book, [{ type: 'putPhotos', photos: added }]))

const { lastPhotos } = await importInto(session, paths, {
  worker,
  signal,
  seen: new Map(),
  skipDuplicates: true,
  onProgress: () => {},
  onAdded: putPhotos,
})
putPhotos(lastPhotos)
for (const { fingerprint } of Object.values(session.book.photos)) {
  const preview = session.photos.read(fingerprint, 'preview')
  if (!preview) throw new Error('A preview is missing')
  const smaller = sharp(preview).resize(1100, 1100, { fit: 'inside' })
  session.photos.put(fingerprint, {
    preview: await smaller.jpeg({ quality: 62, mozjpeg: true }).toBuffer(),
  })
}
await analyseBook(session, {
  worker,
  signal,
  ready: () => undefined,
  onAnalysed: (changes) =>
    putPhotos(
      Object.entries(changes).map(([id, values]) => ({ ...session.book.photos[id]!, ...values })),
    ),
})

const listed = photos.map((about) => {
  const photo = Object.values(session.book.photos).find(({ name }) => name === `${about.name}.jpg`)
  if (!photo) throw new Error(`${about.name} was not added`)
  return { ...about, photo }
})
saveAll((book) => ({
  ...book,
  subtitle: 'Hills, water, animals and snow',
  photos: Object.fromEntries(
    listed.map(({ caption, photo }) => [
      photo.id,
      { ...photo, caption, takenAt: null, dateFrom: null },
    ]),
  ),
  albums: [...Map.groupBy(listed, ({ chapter }) => chapter)].map(([name, inAlbum]) => ({
    id: newId(),
    name,
    photoIds: inAlbum.map(({ photo }) => photo.id),
  })),
}))
saveAll((book) => {
  const draft = draftBook(book, {
    ...usualChoices,
    pages,
    theme: themes.find(({ name }) => name === (process.argv[2] ?? 'Field Notes')) ?? null,
    order: 'library',
    chapters: 'album',
    captions: 'caption',
    into: 'replace',
    skipPoor: false,
  })
  if (draft.leftOut.length) throw new Error(`${draft.leftOut.length} photos were left out`)
  return applyCommands(book, draft.commands)
})
const layoutOn: Record<number, string> = {
  7: 'one-full',
  11: 'one-page',
  14: 'one-full',
  17: 'one-full',
  20: 'one-full',
}
for (const [page, wanted] of Object.entries(layoutOn)) {
  const layout = layouts.find(({ id }) => id === wanted)!
  const pageId = session.book.pages[Number(page) - 1]!.id
  saveAll((book) =>
    applyCommands(book, applyLayout(book, pageId, layout, { skipEmpty: true }).commands),
  )
}
saveAll((book) => ({
  ...book,
  pages: book.pages.map((page) => ({
    ...page,
    objects: page.objects.map((object) =>
      object.kind === 'photo' && book.photos[object.photoId ?? '']?.name === 'Siberian jay.jpg'
        ? { ...object, crop: { ...object.crop, y: 0.39 } }
        : object,
    ),
  })),
}))
const openings = [
  'We walked up whenever the weather let us, and a few times when it did not.',
  'Every road that year seemed to end at a light on a rock.',
  'Nobody posed. The squirrel came closest.',
  'It came late, stayed long, and made everything quiet.',
]
saveAll((book) => ({
  ...book,
  stories: Object.fromEntries(
    Object.entries(book.stories).map(([id, story]) => {
      const [paragraph] = story.paragraphs
      const [run] = paragraph?.runs ?? []
      const isEmpty = run && 'text' in run && !run.text
      return [
        id,
        isEmpty
          ? {
              ...story,
              paragraphs: [{ ...paragraph!, runs: [{ ...run, text: openings.shift()! }] }],
            }
          : story,
      ]
    }),
  ),
}))
const fonts = new Fonts()
await fonts.load(session.book.styles, Object.values(session.book.stories), (path) =>
  readFile(join('packages/text/fonts', path)),
)
for (const warning of checkBook({
  book: session.book,
  drawings: describeBook(session.book, fonts),
  fonts,
})) {
  if (warning.level !== 'warning') continue
  process.stdout.write(`Kept: ${warning.message}\n`)
  saveAll((book) => applyCommands(book, [acceptWarning(book, warning)]))
}
await session.storeOriginals(true)
if (session.originalsMissing().length) throw new Error('An original is missing')
saveAll((book) => ({
  ...book,
  photos: Object.fromEntries(
    Object.entries(book.photos).map(([id, { sourceFile: _file, ...photo }]) => [
      id,
      { ...photo, sourcePath: null },
    ]),
  ),
}))
const target = join(folder, 'finished.pbook')
await session.saveCompleteCopy(target)
session.close()
copyFileSync(target, 'apps/desktop/sample/sample.pbook')
rmSync(folder, { recursive: true, force: true })
process.stdout.write(`${statSync('apps/desktop/sample/sample.pbook').size} bytes\n`)
