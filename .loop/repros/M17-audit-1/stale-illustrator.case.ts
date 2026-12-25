import { globSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBook, includedProfiles, makeSpec } from '@photobook/core'
import { afterAll, expect, test, vi } from 'vitest'
import { answerExports } from '../../../apps/desktop/src/main/exports.ts'
import { exportChannels } from '../../../apps/desktop/src/shared/exports.ts'

type Work = (event: object, ...values: unknown[]) => Promise<unknown>
const handlers = vi.hoisted(() => new Map<string, unknown>())
vi.mock('electron', () => ({
  app: { on: () => {} },
  BrowserWindow: {},
  dialog: {},
  shell: {},
  ipcMain: { handle: (channel: string, work: unknown) => handlers.set(channel, work) },
}))
vi.mock('@photobook/export', async (original) => {
  const actual = await original<typeof import('@photobook/export')>()
  const parts = {
    worker: new URL('../../../packages/export/src/worker.ts', import.meta.url),
    assets: 'packages/export/assets',
    fonts: 'packages/text/fonts',
  }
  return {
    ...actual,
    exportForIllustrator: (request: Parameters<typeof actual.exportForIllustrator>[0]) =>
      actual.exportForIllustrator({ ...request, parts }),
  }
})

const folder = mkdtempSync(join(tmpdir(), 'stale-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

test('an out of date cover is not exported for Illustrator either', async () => {
  const profile = {
    ...includedProfiles[0]!,
    exportedPage: { width: 585, height: 738 },
    exportedCover: { width: 1180, height: 738 },
    spineWidth: 10,
    enteredFor: { pages: 120, paper: 'standard' as const },
  }
  const book = createBook(makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile }))
  const session = { book, path: join(folder, 'book.photobook'), photos: { read: () => undefined } }
  answerExports({ own: () => session } as never, () => null)
  const start = handlers.get(exportChannels.start) as Work
  const sender = { once: () => {}, off: () => {}, send: () => {}, isDestroyed: () => false }
  const reply = await start(
    { sender, senderFrame: { url: 'app://photobook/index.html' } },
    'session',
    { kind: 'illustrator', range: null, embedPhotos: false },
  )
  console.log(JSON.stringify(reply))
  expect(globSync('**/cover.pdf', { cwd: folder })).toEqual([])
}, 120_000)
