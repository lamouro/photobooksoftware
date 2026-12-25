import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import {
  applyCommands,
  type Book,
  type Change,
  createBook,
  difference,
  type Photo,
} from '@photobook/core'
import { draftBook, usualChoices } from '@photobook/layouts'
import { spec } from '../../../packages/core/tests/sample-book.ts'
import { BookSession, createBookFile } from '../src/main/books/session.ts'
import { analyseBook } from '../src/main/photos/analysing.ts'
import { importInto } from '../src/main/photos/importing.ts'

type Size = { pages: number; photos: number; long: number; analysed?: boolean }

async function shootMany(folder: string, count: number, long: number): Promise<string[]> {
  mkdirSync(folder, { recursive: true })
  const short = Math.round((long * 2) / 3)
  const speck = 64
  const paths: string[] = []
  for (let index = 0; index < count; index += 1) {
    const [width, height] = index % 3 === 2 ? [short, long] : [long, short]
    const hue = (index * 47) % 360
    const scene = `<svg width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="hsl(${hue} 45% 65%)"/>
      <circle cx="${width * (0.2 + (index % 7) / 10)}" cy="${height * 0.6}" r="${short / 4}"
        fill="hsl(${(hue + 40) % 360} 60% ${25 + (index % 30)}%)"/></svg>`
    const grain = Buffer.from(
      Uint8Array.from({ length: speck * speck * 4 }, (_, at) =>
        at % 4 === 3 ? 48 : Math.imul(at + index * 977, 2654435761) >>> 24,
      ),
    )
    const path = join(folder, `IMG_${String(index + 1).padStart(4, '0')}.jpg`)
    await sharp(Buffer.from(scene))
      .composite([{ input: grain, raw: { width: speck, height: speck, channels: 4 }, tile: true }])
      .jpeg({ quality: 88 })
      .toFile(path)
    paths.push(path)
  }
  return paths
}

export async function writeLargeBook(
  folder: string,
  { pages, photos, long, analysed = true }: Size,
): Promise<string> {
  const paths = await shootMany(join(folder, 'shots'), photos, long)
  const session = await createBookFile(createBook(spec, { title: 'A long year' }), {
    booksFolder: folder,
    backupsFolder: join(folder, 'backups'),
    version: '0.0.0',
  })
  if (!(session instanceof BookSession)) throw new Error('The book was not created')
  const save = (change: Change) => {
    const reply = session.save(change)
    if (!reply.saved) throw new Error(`Not saved: ${reply.reason}`)
  }
  const putPhotos = (added: Photo[]) =>
    save(
      difference(session.book, applyCommands(session.book, [{ type: 'putPhotos', photos: added }])),
    )
  const { lastPhotos } = await importInto(session, paths, {
    worker: resolve('dist/app/photos/worker.js'),
    signal: new AbortController().signal,
    seen: new Map(),
    skipDuplicates: false,
    onProgress: () => {},
    onAdded: putPhotos,
  })
  putPhotos(lastPhotos)
  if (analysed)
    await analyseBook(session, {
      worker: resolve('dist/app/photos/worker.js'),
      signal: new AbortController().signal,
      ready: () => undefined,
      onAnalysed: (changes) =>
        putPhotos(
          Object.entries(changes).map(([id, values]) => ({
            ...session.book.photos[id]!,
            ...values,
          })),
        ),
    })
  const { book } = session
  const { commands } = draftBook(book, { ...usualChoices, pages, into: 'replace' })
  const drafted: Book = applyCommands(book, commands)
  save(difference(book, drafted))
  await session.storeOriginals(true)
  const { path } = session
  session.close()
  return path
}
