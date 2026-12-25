import { mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  _electron,
  type ElectronApplication,
  expect,
  type Locator,
  type Page,
  test as base,
  type TestInfo,
} from '@playwright/test'
import { type Book, type Command, createEditor } from '@photobook/core'
import { spec } from '../../../packages/core/tests/sample-book.ts'
import sharp from 'sharp'
import type { OpenedBook, OpenReply } from '../src/shared/books.ts'

export type Started = { app: ElectronApplication; home: Page }
type Options = { scale?: number; args?: string[]; data?: string }

export const launchArgs = (info: TestInfo, { scale = 1, args = [], data = 'data' }: Options) => [
  ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
  `--user-data-dir=${info.outputPath(data)}`,
  `--force-device-scale-factor=${scale}`,
  'dist/app',
  ...args,
]

export async function start(info: TestInfo, options: Options = {}): Promise<Started> {
  const documents = info.outputPath('documents')
  mkdirSync(documents, { recursive: true })
  const app = await _electron.launch({
    args: ['-r', resolve('apps/desktop/tests/before-start.cjs'), ...launchArgs(info, options)],
    env: { ...process.env, TEST_DOCUMENTS: documents },
    colorScheme: null,
  })
  return { app, home: await app.firstWindow() }
}

export async function released(folder: string): Promise<void> {
  await expect(() => {
    renameSync(folder, `${folder}-moved`)
    renameSync(`${folder}-moved`, folder)
  }).toPass({ timeout: 30_000 })
}

export const filesIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((name) => join(folder, name))
    .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile())

export async function closedFiles(app: ElectronApplication, info: TestInfo): Promise<string[]> {
  await app.close()
  await released(info.outputPath('data'))
  return [...filesIn(info.outputPath('data')), ...filesIn(info.outputPath('documents'))]
}

export const test = base.extend<{ scale: number; started: Started }>({
  scale: [1, { option: true }],
  started: async ({ scale }, use, info) => {
    const started = await start(info, { scale })
    await use(started)
    await started.app.close()
  },
})

function opened(reply: OpenReply | null): OpenedBook {
  if (!reply?.opened) throw new Error(`Not opened: ${reply?.reason}`)
  return reply
}

export const bookPath = (info: TestInfo, name: string) =>
  info.outputPath('documents', 'Photo Books', `${name}.pbook`)

export async function makeBook(
  home: Page,
  title: string,
  commands: (book: Book) => Command[] = () => [],
): Promise<void> {
  const { book, sessionId } = opened(
    await home.evaluate((choices) => window.books.create(choices), { spec, title, author: '' }),
  )
  const editor = createEditor(book, (change) =>
    home.evaluate(([id, sent]) => window.books.save(id, sent), [sessionId, change] as const),
  )
  const edits = commands(book)
  if (edits.length) editor.edit(edits)
  expect(await editor.flush()).toBe(true)
  await home.evaluate((id) => window.books.close(id), sessionId)
}

export async function newWindow(app: ElectronApplication, open: () => Promise<unknown>) {
  const [page] = await Promise.all([app.waitForEvent('window'), open()])
  return page
}

export const makeInWindow = ({ app, home }: Started, title: string) =>
  newWindow(app, async () => {
    const { sessionId } = opened(
      await home.evaluate((choices) => window.books.create(choices), { spec, title, author: '' }),
    )
    await home.evaluate((id) => window.books.show(id), sessionId)
  })

export async function answerDialogs(app: ElectronApplication, paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: chosen.length === 0, filePaths: chosen })
    dialog.showSaveDialog = () =>
      Promise.resolve({ canceled: chosen.length === 0, filePath: chosen[0] ?? '' })
  }, paths)
}

export async function capture(page: Page, name: string): Promise<void> {
  const own = await page.evaluate(() => devicePixelRatio)
  const view = await page.context().newCDPSession(page)
  for (const scale of own === 1 ? [2, 1] : [own]) {
    if (scale !== own) {
      const size = { width: 0, height: 0, deviceScaleFactor: scale, mobile: false }
      await view.send('Emulation.setDeviceMetricsOverride', size)
    } else await view.send('Emulation.clearDeviceMetricsOverride')
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(scale)
    await page.evaluate(
      () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
    )
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      const file = `${name}-${Math.round(scale * 100)}-${colorScheme}.png`
      await page.screenshot({ path: join('dist/screens', file) })
    }
    await page.emulateMedia({ colorScheme: null })
  }
  await view.detach()
}

export async function fitsWindow(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement
    return scrollWidth <= clientWidth && scrollHeight <= clientHeight
  })
}

export async function dropFiles(
  page: Page,
  target: Locator,
  paths: string[],
  at = { x: 0, y: 0 },
): Promise<void> {
  await page.evaluate(() => {
    const input = document.createElement('input')
    Object.assign(input, { type: 'file', multiple: true, id: 'dropped-files', hidden: true })
    document.body.append(input)
  })
  await page.setInputFiles('#dropped-files', paths)
  await target.evaluate((element, { x, y }) => {
    const input = document.querySelector<HTMLInputElement>('#dropped-files')
    const dataTransfer = new DataTransfer()
    for (const file of input?.files ?? []) dataTransfer.items.add(file)
    for (const type of ['dragover', 'drop']) {
      const { left, top } = element.getBoundingClientRect()
      const place = { clientX: left + x, clientY: top + y }
      const how = { bubbles: true, cancelable: true, dataTransfer, ...place }
      element.dispatchEvent(new DragEvent(type, how))
    }
    input?.remove()
  }, at)
}

export async function closeWindow(app: ElectronApplication, page: Page): Promise<void> {
  const window = await app.browserWindow(page)
  await Promise.all([
    page.waitForEvent('close'),
    window.evaluate((open) => open.close()).catch(() => {}),
  ])
}

const shapes = [
  [900, 600],
  [600, 900],
  [800, 800],
  [1200, 500],
] as const

export async function shoot(folder: string, count: number): Promise<string[]> {
  mkdirSync(folder, { recursive: true })
  const paths: string[] = []
  for (let index = 0; index < count; index += 1) {
    const [width, height] = shapes[index % shapes.length] ?? shapes[0]
    const drawing = `<svg width="${width}" height="${height}"><rect width="100%" height="100%"
      fill="hsl(${(index * 47) % 360} 45% 65%)"/><circle cx="${width / 2}" cy="${height * 0.6}"
      r="${height / 4}" fill="hsl(${(index * 47 + 40) % 360} 60% 40%)"/></svg>`
    const path = join(folder, `IMG_${index + 1}.jpg`)
    writeFileSync(path, await sharp(Buffer.from(drawing)).jpeg().toBuffer())
    paths.push(path)
  }
  return paths
}
