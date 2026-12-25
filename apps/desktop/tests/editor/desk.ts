import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron, type ElectronApplication, type Page, test as base } from '@playwright/test'
import {
  addObject,
  applyCommands,
  type Book,
  type Command,
  createBook,
  type Id,
  includedProfiles,
  makeSpec,
  type PageObject,
  type PhotoFrame,
  type Point,
  spreadObjects,
  spreadsOf,
  toScreen,
} from '@photobook/core'
import react from '@vitejs/plugin-react'
import sharp from 'sharp'
import { build } from 'vite'
import { photoRecord } from '../../../../packages/core/tests/sample-book.ts'
import { fingerprintOf } from '../../src/main/books/photo-store.ts'
import { BookSession, createBookFile } from '../../src/main/books/session.ts'
import type { EditorSettings } from '../../src/renderer/editor/settings.ts'
import type { Harness } from './harness.tsx'

declare global {
  var harness: Harness
}

const scenes = [
  ['#a9d2e8', '#2f6f8f', '#e8c98a'],
  ['#f2b28a', '#7a3f55', '#f7e3b0'],
  ['#cfe3c2', '#3f6b45', '#f5f0d8'],
  ['#d8d4ea', '#4b4a7a', '#f0d6c8'],
]

async function scene(index: number) {
  const [sky, land, sun] = scenes[index % scenes.length] ?? []
  const isTall = index % 3 === 2
  const [width, height] = isTall ? [1200, 1600] : [1600, 1200]
  const across = 200 + ((index * 370) % 900)
  const picture = sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${sky}"/>
      <circle cx="${across}" cy="330" r="130" fill="${sun}"/>
      <path d="M0 800 Q400 500 800 780 T1600 700 V1600 H0Z" fill="${land}"/>
      <path d="M0 1000 Q500 800 900 1000 T1600 900 V1600 H0Z" fill="${land}" opacity=".7"/>
    </svg>`),
  )
  const preview = await picture.jpeg({ quality: 88 }).toBuffer()
  const thumbnail = await sharp(preview).resize(320, 320, { fit: 'inside' }).jpeg().toBuffer()
  const fingerprint = fingerprintOf(preview)
  const size = isTall ? { width: 3000, height: 4000 } : { width: 4000, height: 3000 }
  return {
    photo: photoRecord(fingerprint, { name: `sample-${index + 1}.jpg`, ...size }),
    files: { preview, thumbnail, original: preview },
  }
}

export type Desk = {
  app: ElectronApplication
  page: Page
  book: Book
  photoIds: Id[]
  open: (setUp?: (desk: Desk) => Command[], options?: OpenOptions) => Promise<Desk>
}
type OpenOptions = {
  spread?: number
  settings?: Partial<EditorSettings>
  name?: string
  spec?: Parameters<typeof makeSpec>[0]
  photos?: number
}

const harnessPath = (index: number) => `editor-tests-${index}`

export const test = base.extend<{ desk: Desk }, { harnessBuilt: string }>({
  harnessBuilt: [
    async ({ browserName: _browserName }, use, info) => {
      const folder = harnessPath(info.workerIndex)
      await build({
        configFile: false,
        logLevel: 'error',
        base: './',
        root: 'apps/desktop/tests/editor',
        plugins: [react()],
        build: {
          outDir: resolve('dist/app/renderer', folder),
          emptyOutDir: true,
          target: 'chrome156',
          minify: false,
          modulePreload: false,
          assetsInlineLimit: 0,
          rolldownOptions: { input: 'apps/desktop/tests/editor/harness.html' },
        },
      })
      await use(folder)
    },
    { scope: 'worker' },
  ],
  desk: async ({ harnessBuilt }, use, info) => {
    const documents = info.outputPath('documents')
    mkdirSync(documents, { recursive: true })
    const app = await _electron.launch({
      args: [
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
        `--user-data-dir=${info.outputPath('data')}`,
        'dist/app',
      ],
    })
    await app.evaluate((electron, folder) => electron.app.setPath('documents', folder), documents)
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
    await page.waitForFunction(() => 'harness' in globalThis)
    const settingsFor = (folder: string) => ({
      booksFolder: join(documents, folder),
      backupsFolder: info.outputPath('backups'),
      version: '1.0.0',
    })
    const desk: Desk = {
      app,
      page,
      book: undefined as never,
      photoIds: [],
      open: async (setUp = () => [], options = {}) => {
        const { spread = 1, settings = {}, name = 'Trip', photos = 4 } = options
        const spec = makeSpec(
          options.spec ?? {
            size: '8x10',
            cover: 'softcover',
            paper: 'standard',
            profile: includedProfiles[0]!,
          },
        )
        const made = await Promise.all(Array.from({ length: photos }, (_, index) => scene(index)))
        const plain = applyCommands(createBook(spec, { title: name }), [
          { type: 'putPhotos', photos: made.map(({ photo }) => photo) },
        ])
        const photoIds = made.map(({ photo }) => photo.id)
        const book = applyCommands(plain, setUp({ ...desk, book: plain, photoIds }))
        const session = await createBookFile(book, settingsFor(name))
        if (!(session instanceof BookSession)) throw new Error('No book')
        for (const { photo, files } of made) session.photos.put(photo.fingerprint, files)
        const { path } = session
        session.close()
        await app.evaluate(({ dialog }, chosen) => {
          dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] })
        }, path)
        await page.evaluate((wanted) => harness.open(wanted), settings)
        await page.getByRole('application').waitFor()
        await page
          .getByRole('navigation', { name: 'Pages' })
          .getByRole('button')
          .nth(spread)
          .click()
        await page.waitForTimeout(300)
        return { ...desk, book, photoIds }
      },
    }
    await use(desk)
    await app.close()
    if (problems.length) throw new Error(problems.join('\n'))
  },
})

export const bookOf = (page: Page): Promise<Book> => page.evaluate(() => harness.book())

export async function objects(page: Page, spread = 1): Promise<PageObject[]> {
  const book = await bookOf(page)
  return spreadObjects(book, spreadsOf(book)[spread]!).map(({ object }) => object)
}

export const photosOf = async (page: Page, spread = 1): Promise<PhotoFrame[]> =>
  (await objects(page, spread)).filter((object) => object.kind === 'photo')

export async function at(page: Page, x: number, y: number): Promise<Point> {
  const box = (await page.getByRole('application').boundingBox())!
  const view = await page.evaluate(() => harness.view())
  const point = toScreen(view, { x, y })
  return { x: box.x + point.x, y: box.y + point.y }
}

export async function click(page: Page, x: number, y: number): Promise<void> {
  const point = await at(page, x, y)
  await page.mouse.click(point.x, point.y)
}

export async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  { steps = 6, drop = true }: { steps?: number; drop?: boolean } = {},
): Promise<void> {
  const [start, end] = [await at(page, ...from), await at(page, ...to)]
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps })
  if (drop) await page.mouse.up()
}

export const frameOn = (
  book: Book,
  photoId: Id | null,
  box: Partial<PhotoFrame>,
  pageIndex = 1,
): Command[] => {
  const { commands } = addObject(book, spreadsOf(book)[1]!, 'photo')
  return commands.map((command) =>
    command.type === 'addObjects'
      ? {
          ...command,
          pageId: book.pages[pageIndex]!.id,
          objects: command.objects.map((object) => ({ ...object, photoId, ...box }) as PageObject),
        }
      : command,
  )
}
