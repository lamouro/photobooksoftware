import { mkdirSync } from 'node:fs'
import {
  _electron,
  type ElectronApplication,
  expect,
  type Page,
  test as base,
  type TestInfo,
} from '@playwright/test'
import { type Book, createEditor, type Id, wholeBook } from '@photobook/core'
import { randomEdit, randomFrom } from '../../../packages/core/tests/random-edits.ts'
import { spec } from '../../../packages/core/tests/sample-book.ts'
import type { BooksBridge, OpenedBook, OpenReply } from '../src/shared/books.ts'

declare global {
  interface Window {
    books: BooksBridge
  }
}

type Started = { app: ElectronApplication; page: Page }

async function start(info: TestInfo): Promise<Started> {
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
  return { app, page: await app.firstWindow() }
}

const test = base.extend<{ started: Started }>({
  started: async ({ browserName: _browserName }, use, info) => {
    const started = await start(info)
    await use(started)
    await started.app.close()
  },
})

function opened(reply: OpenReply | null): OpenedBook {
  if (!reply?.opened) throw new Error(`Not opened: ${reply?.reason}`)
  return reply
}

const create = async (page: Page, title: string) =>
  opened(
    await page.evaluate((choices) => window.books.create(choices), { spec, title, author: '' }),
  )

async function choose({ app, page }: Started, path: string): Promise<OpenReply | null> {
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] })
  }, path)
  return page.evaluate(() => window.books.choose())
}

const bookPath = (info: TestInfo, name: string) =>
  info.outputPath('documents', 'Photo Books', `${name}.pbook`)

const editorFor = (page: Page, { book, sessionId }: OpenedBook) =>
  createEditor(book, (change) =>
    page.evaluate(([id, sent]) => window.books.save(id, sent), [sessionId, change] as const),
  )

const content = ({ changedAt: _changedAt, ...book }: Book) => book

test('a book made in the page is saved, closed and opened again', async ({ started }, info) => {
  const { page } = started
  const made = await create(page, 'Trip')
  expect(made).toMatchObject({ name: 'Trip', viewing: null, crashedAt: null, recovered: null })
  const editor = editorFor(page, made)
  const random = randomFrom(5)
  for (let count = 0; count < 40; count += 1)
    editor.edit(randomEdit(editor.state().history.book, random))
  expect(await editor.flush()).toBe(true)
  expect(await choose(started, bookPath(info, 'Trip'))).toEqual({
    opened: false,
    reason: 'alreadyOpen',
    sessionId: made.sessionId,
  })
  await page.evaluate((id) => window.books.close(id), made.sessionId)
  const again = opened(await choose(started, bookPath(info, 'Trip')))
  expect(content(again.book)).toEqual(content(editor.state().history.book))
  const [backup] = await page.evaluate((id) => window.books.backups(id), again.sessionId)
  const restored = opened(
    await page.evaluate(([id, time]) => window.books.restore(id, time), [
      again.sessionId,
      backup!.takenAt,
    ] as const),
  )
  expect(restored.name).toContain('(backup ')
})

test('requests with the wrong shape or for another book are refused', async ({ started }) => {
  const { page } = started
  const { sessionId, book } = await create(page, 'Trip')
  const change = wholeBook(book)
  const wrong: [Id, unknown][] = [
    [sessionId, { ...change, values: { title: 5 } }],
    [sessionId, { ...change, pageIds: [], pages: { '../x': null } }],
    [sessionId, null],
    ['0', change],
    ['constructor', change],
  ]
  for (const [id, sent] of wrong) {
    const reply = await page.evaluate(
      ([to, value]) =>
        window.books.save(to, value as never).then(
          () => 'saved',
          () => 'refused',
        ),
      [id, sent] as const,
    )
    expect(reply).toBe('refused')
  }
  const reply = await page.evaluate(([id, sent]) => window.books.save(id, sent), [
    sessionId,
    change,
  ] as const)
  expect(reply.saved).toBe(true)
})

test('closing the window waits for the last change', async ({
  browserName: _browserName,
}, info) => {
  const started = await start(info)
  const { app, page } = started
  const made = await create(page, 'Last')
  await page.evaluate(
    ([id, change]) =>
      window.books.onClosing(async () => {
        await new Promise((ready) => setTimeout(ready, 300))
        return (await window.books.save(id, change)).saved
      }),
    [
      made.sessionId,
      { ...wholeBook(made.book), values: { title: 'Typed just before closing' } },
    ] as const,
  )
  const ended = new Promise<void>((resolve) => app.once('close', () => resolve()))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
  await ended
  const next = await start(info)
  const again = opened(await choose(next, bookPath(info, 'Last')))
  expect(again.book.title).toBe('Typed just before closing')
  expect(again.crashedAt).toBeNull()
  await next.app.close()
})

test('a book that was killed 50 times loses at most a second each time', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(480_000)
  const random = randomFrom(Date.now())
  const losses: number[] = []
  let made: { at: number; book: Book }[] = []
  let killedAt = 0
  for (let round = 0; round <= 50; round += 1) {
    const started = await start(info)
    const { app, page } = started
    const book = round
      ? opened(await choose(started, bookPath(info, 'Killed')))
      : await create(page, 'Killed')
    if (round) {
      const text = JSON.stringify(sorted(content(book.book)))
      const kept = made.findLastIndex(
        (state) => JSON.stringify(sorted(content(state.book))) === text,
      )
      expect(kept, `round ${round}`).toBeGreaterThanOrEqual(0)
      losses.push(Math.max(0, killedAt - (made[kept + 1]?.at ?? killedAt)))
      expect(book.recovered).toBeNull()
      expect(book.crashedAt).toBe(book.book.changedAt)
    }
    if (round === 50) {
      await app.close()
      break
    }
    const editor = editorFor(page, book)
    made = [{ at: Date.now(), book: book.book }]
    const process = app.process()
    const exited = new Promise((resolve) => process.once('exit', resolve))
    const end = Date.now() + 100 + random() * 1100
    while (Date.now() < end) {
      editor.edit(randomEdit(editor.state().history.book, random))
      made.push({ at: Date.now(), book: editor.state().history.book })
      await new Promise((resolve) => setTimeout(resolve, random() * 30))
    }
    killedAt = Date.now()
    process.kill('SIGKILL')
    await exited
  }
  const worst = Math.max(...losses)
  info.annotations.push({ type: 'most work lost', description: `${worst} ms` })
  expect(losses).toHaveLength(50)
  expect(worst).toBeLessThanOrEqual(1000)
})

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, sorted(item)]),
  )
}
