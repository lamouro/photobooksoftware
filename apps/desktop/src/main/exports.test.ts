import { globSync } from 'node:fs'
import { join } from 'node:path'
import { type Book, createBook, includedProfiles, makeSpec, type Photo } from '@photobook/core'
import { beforeEach, expect, test, vi } from 'vitest'
import { photoRecord } from '../../../../packages/core/tests/sample-book.ts'
import { temporaryFolder } from '../../tests/books/testing.ts'
import { type ExportChoices, exportChannels, type ExportReply } from '../shared/exports.ts'
import { readSource } from './books/copy.ts'
import { fingerprintOf } from './books/photo-store.ts'
import { answerExports } from './exports.ts'
import { checkSources, readNewVersion } from './photos/sources.ts'
import { Places } from './places.ts'

type Work = (event: object, ...values: unknown[]) => Promise<unknown>
const { handlers, touched, shared } = vi.hoisted(() => ({
  handlers: new Map<string, unknown>(),
  touched: [] as string[],
  shared: new Map<string, Buffer>(),
}))
vi.mock('electron', () => ({
  app: { on: () => {} },
  BrowserWindow: {},
  dialog: {},
  shell: {},
  ipcMain: { handle: (channel: string, work: unknown) => handlers.set(channel, work) },
}))
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof import('node:fs/promises')>()
  return {
    ...actual,
    readFile: async (path: string) => {
      touched.push(path)
      return shared.get(path) ?? actual.readFile(path)
    },
    stat: (path: string) => {
      touched.push(path)
      return actual.stat(path)
    },
  }
})
vi.mock('@photobook/export', async (original) => {
  const actual = await original<typeof import('@photobook/export')>()
  const { parts } = await import('../../../../packages/export/tests/books.ts')
  type Request = Parameters<typeof actual.exportForIllustrator>[0]
  return {
    ...actual,
    exportPrint: (request: Request) => actual.exportPrint({ ...request, parts }),
    exportForIllustrator: (request: Request) => actual.exportForIllustrator({ ...request, parts }),
  }
})
vi.setConfig({ testTimeout: 120_000 })

const sender = { once: () => {}, off: () => {}, send: () => {}, isDestroyed: () => false }
const ask = (channel: string, ...values: unknown[]) =>
  (handlers.get(channel) as Work)(
    { sender, senderFrame: { url: 'app://photobook/index.html' } },
    ...values,
  )

beforeEach(() => {
  touched.length = 0
})

const bookFor = (pages: number, width = 1180): Book =>
  createBook(
    makeSpec({
      size: '8x10',
      cover: 'softcover',
      paper: 'standard',
      profile: {
        ...includedProfiles[0]!,
        exportedPage: { width: 585, height: 738 },
        exportedCover: { width, height: 738 },
        spineWidth: 10,
        enteredFor: { pages, paper: 'standard' },
      },
    }),
  )

async function exported(book: Book, choices: ExportChoices) {
  const folder = temporaryFolder()
  const session = { book, path: join(folder, 'book.pbook'), photos: { read: () => undefined } }
  answerExports({ own: () => session } as never, () => null)
  const reply = (await ask(exportChannels.start, 'session', choices)) as ExportReply
  return { reply, covers: globSync('**/cover.pdf', { cwd: folder }).length }
}

test('a cover whose size is out of date or impossible is left out of every export', async () => {
  const all: ExportChoices[] = [
    { kind: 'print', cover: true },
    { kind: 'illustrator', range: null, embedPhotos: false },
  ]
  for (const choices of all) {
    expect(await exported(bookFor(20), choices)).toMatchObject({
      covers: 1,
      reply: { kind: 'done', coverLeftOut: false },
    })
    for (const book of [bookFor(120), bookFor(20, 200)]) {
      expect(await exported(book, choices)).toMatchObject({
        covers: 0,
        reply: { kind: 'done', coverLeftOut: true },
      })
    }
  }
})

test('a computer that a book names as the place of a photo is never contacted', async () => {
  const photos = [
    String.raw`\\evil.example\share\photo.jpg`,
    '//evil.example/share/photo.jpg',
    String.raw`\\?\UNC\evil.example\share\photo.jpg`,
  ].map((sourcePath, index): Photo => photoRecord(`print${index}`, { sourcePath }))
  const ids = photos.map(({ id }) => id)
  const book = { ...bookFor(20), photos: Object.fromEntries(photos.map((each) => [each.id, each])) }
  const session = { book, originalsMissing: () => photos, photos: { keys: () => [] } }
  answerExports({ own: () => session } as never, () => null)
  expect(await ask(exportChannels.missingOriginals, 'session')).toEqual(ids)
  expect(await checkSources(session as never)).toEqual({ missing: [], changed: [], unchecked: ids })
  for (const photo of photos) {
    expect(await readSource(photo)).toBeUndefined()
    expect(await readNewVersion(session as never, photo, '')).toBeNull()
  }
  expect(touched).toEqual([])
})

test('a photo on a network folder this person uses is found for an export', async () => {
  const sourcePath = String.raw`\\nas\photos\beach.jpg`
  const original = Buffer.from('A photo on the home server')
  shared.set(sourcePath, original)
  const places = new Places(join(temporaryFolder(), 'places.json'))
  places.remember([String.raw`\\nas\photos`])
  const photo = photoRecord(fingerprintOf(original), { sourcePath })
  const strange = photoRecord('0'.repeat(64), { sourcePath: String.raw`\\other\photos\beach.jpg` })
  const session = {
    originalsMissing: () => [photo, strange],
    knowsPlace: (path: string) => places.knows(path),
  }
  answerExports({ own: () => session } as never, () => null)
  expect(await ask(exportChannels.missingOriginals, 'session')).toEqual([strange.id])
  expect(touched).toEqual([sourcePath])
})
