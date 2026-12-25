import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron, type ElectronApplication, type Page, test as base } from '@playwright/test'
import {
  applyCommands,
  type Book,
  type BookSpec,
  type Command,
  createBook,
  type Id,
} from '@photobook/core'
import react from '@vitejs/plugin-react'
import sharp from 'sharp'
import { build } from 'vite'
import {
  photoFrame,
  photoRecord,
  storyOf,
  textBox,
} from '../../../../packages/core/tests/sample-book.ts'
import { fingerprintOf } from '../../src/main/books/photo-store.ts'
import { BookSession, createBookFile } from '../../src/main/books/session.ts'
import type { BooksBridge } from '../../src/shared/books.ts'
import type { ExportsBridge } from '../../src/shared/exports.ts'
import type { Harness, Shown } from './shown.ts'

declare global {
  var screens: Harness
  interface Window {
    books: BooksBridge
    exporting: ExportsBridge
  }
}

export const measured: BookSpec = {
  size: '8x10',
  trim: { width: 576, height: 720 },
  cover: 'softcover',
  paper: 'standard',
  profile: {
    id: 'blurb-style',
    name: 'Measured printer',
    exportedPage: { width: 585, height: 738 },
    bleed: { top: 9, bottom: 9, outside: 9, inside: 0 },
    safeMargin: 18,
    hardcoverSafeMargin: 72,
    exportedCover: { width: 1180, height: 738 },
    spineWidth: 10,
    flapWidth: null,
    hingeWidth: null,
    coverWrap: null,
    enteredFor: { pages: 20, paper: 'standard' },
    color: 'cmyk',
    pageFileLimit: 0,
    coverFileLimit: 0,
    spreads: false,
    cropMarks: false,
  },
}

const scenes = [
  ['#a9c4ce', '#4f6f7a', '#dcc9a0'],
  ['#d8b49c', '#6d4a52', '#e6d8b4'],
  ['#c6d2bc', '#55705a', '#e8e3cc'],
  ['#cbc8d8', '#55546f', '#dccabf'],
]

const sceneCount = 21
let made: ReturnType<typeof makeScenes> | undefined

async function scene(index: number) {
  const [sky, land, sun] = scenes[index % scenes.length] ?? []
  const [width, height] = index % 2 ? [1500, 2000] : [2000, 1500]
  const picture = await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${sky}"/>
      <circle cx="${300 + index * 50}" cy="380" r="150" fill="${sun}"/>
      <path d="M0 930 Q500 570 1000 890 T2000 790 V2000 H0Z" fill="${land}"/>
      <path d="M0 1180 Q640 930 1070 1180 T2000 1070 V2000 H0Z" fill="${sun}" opacity=".5"/>
    </svg>`),
  )
    .jpeg({ quality: 90 })
    .toBuffer()
  const small = (edge: number) =>
    sharp(picture).resize(edge, edge, { fit: 'inside' }).jpeg().toBuffer()
  const [preview, thumbnail] = await Promise.all([small(1600), small(320)])
  const fingerprint = fingerprintOf(picture)
  const photo = photoRecord(fingerprint, { name: `shore-${index + 1}.jpg`, width, height })
  return { photo, files: { preview, thumbnail, original: picture } }
}

const makeScenes = () => Promise.all(Array.from({ length: sceneCount }, (_, index) => scene(index)))

function fill(book: Book, photoIds: Id[]): Command[] {
  const title = storyOf('A week by the sea')
  const pages = book.pages.flatMap((page, index): Command[] => {
    const story = storyOf(`Notes from day ${index + 1}. Page `)
    const isWide = index % 2 === 0
    const frame = photoFrame(photoIds[index]!, {
      x: isWide ? 60 : 108,
      y: 60,
      width: isWide ? 456 : 360,
      height: isWide ? 342 : 480,
    })
    const text = { ...textBox(story.id), x: 60, y: 580, width: 456, height: 80 }
    return [
      { type: 'putStories', stories: [story] },
      { type: 'addObjects', pageId: page.id, objects: [frame, text] },
    ]
  })
  return [
    ...pages,
    { type: 'putStories', stories: [title] },
    {
      type: 'changePage',
      pageId: book.cover.id,
      values: { background: { kind: 'color', color: { space: 'rgb', r: 214, g: 224, b: 226 } } },
    },
    {
      type: 'addObjects',
      pageId: book.cover.id,
      objects: [
        photoFrame(photoIds.at(-1)!, { x: 646, y: 90, width: 456, height: 342 }),
        { ...textBox(title.id), x: 646, y: 480, width: 456, height: 80 },
      ],
    },
  ]
}

type Setup = {
  title?: string
  spec?: BookSpec
  change?: (book: Book, photoIds: Id[]) => Command[]
  withoutOriginals?: boolean
}
export type Desk = {
  app: ElectronApplication
  page: Page
  documents: string
  open: (first: Shown, setup?: Setup) => Promise<Id>
}

export const test = base.extend<{ scale: number; desk: Desk }, { harnessBuilt: string }>({
  scale: [1, { option: true }],
  harnessBuilt: [
    async ({ browserName: _browserName }, use, info) => {
      const folder = `check-tests-${info.workerIndex}`
      await build({
        configFile: false,
        logLevel: 'error',
        base: './',
        root: 'apps/desktop/tests/check',
        plugins: [react()],
        build: {
          outDir: resolve('dist/app/renderer', folder),
          emptyOutDir: true,
          target: 'chrome156',
          minify: false,
          modulePreload: false,
          assetsInlineLimit: 0,
          rolldownOptions: { input: 'apps/desktop/tests/check/harness.html' },
        },
      })
      await use(folder)
    },
    { scope: 'worker' },
  ],
  desk: async ({ harnessBuilt, scale }, use, info) => {
    const documents = info.outputPath('documents')
    mkdirSync(documents, { recursive: true })
    const app = await _electron.launch({
      args: [
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
        `--user-data-dir=${info.outputPath('data')}`,
        `--force-device-scale-factor=${scale}`,
        'dist/app',
      ],
      colorScheme: null,
    })
    const page = await app.firstWindow()
    await page.getByRole('heading').waitFor()
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(String(error.stack ?? error)))
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text())
    })
    await app.evaluate(
      ({ BrowserWindow }, address) => BrowserWindow.getAllWindows()[0]?.loadURL(address),
      `app://photobook/${harnessBuilt}/harness.html`,
    )
    await page.waitForFunction(() => 'screens' in globalThis)
    await use({
      app,
      page,
      documents,
      open: async (first, setup = {}) => {
        const { title = 'Trip', spec = measured, change = () => [] } = setup
        const pictures = await (made ??= makeScenes())
        const photoIds = pictures.map(({ photo }) => photo.id)
        const plain = applyCommands(createBook(spec, { title }), [
          { type: 'putPhotos', photos: pictures.map(({ photo }) => photo) },
        ])
        const filled = applyCommands(plain, fill(plain, photoIds))
        const book = applyCommands(filled, change(filled, photoIds))
        const session = await createBookFile(book, {
          booksFolder: documents,
          backupsFolder: info.outputPath('backups'),
          version: '1.0.0',
        })
        if (!(session instanceof BookSession)) throw new Error('No book')
        for (const { photo, files } of pictures) {
          const { original, ...rest } = files
          session.photos.put(
            photo.fingerprint,
            setup.withoutOriginals ? rest : { ...rest, original },
          )
        }
        const { path } = session
        session.close()
        await app.evaluate(({ dialog }, chosen) => {
          dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] })
        }, path)
        return page.evaluate((wanted) => screens.open(wanted), first)
      },
    })
    await app.close()
    if (problems.length) throw new Error(problems.join('\n'))
  },
})

export async function capture(page: Page, name: string): Promise<void> {
  const scale = await page.evaluate(() => Math.round(devicePixelRatio * 100))
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: join('dist/screens', `${name}-${scale}-${colorScheme}.png`) })
  }
  await page.emulateMedia({ colorScheme: null })
}
