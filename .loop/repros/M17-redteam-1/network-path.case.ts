import { expect, test, vi } from 'vitest'
import { answerExports } from '../../../apps/desktop/src/main/exports.ts'
import { exportChannels } from '../../../apps/desktop/src/shared/exports.ts'

type Work = (event: object, ...values: unknown[]) => Promise<unknown>
const { handlers, opened } = vi.hoisted(() => ({
  handlers: new Map<string, unknown>(),
  opened: [] as string[],
}))
vi.mock('electron', () => ({
  app: { on: () => {} },
  BrowserWindow: {},
  dialog: {},
  shell: {},
  ipcMain: { handle: (channel: string, work: unknown) => handlers.set(channel, work) },
}))
vi.mock('node:fs/promises', async (original) => ({
  ...(await original<object>()),
  readFile: (path: string) => {
    opened.push(path)
    return Promise.reject(new Error('Nobody answers'))
  },
}))

test('opening the export window never contacts a computer that a book names', async () => {
  const photo = { id: 'a', fingerprint: 'f', sourcePath: '\\\\evil.example\\share\\photo.jpg' }
  answerExports({ own: () => ({ originalsMissing: () => [photo] }) } as never, () => null)
  const missing = handlers.get(exportChannels.missingOriginals) as Work
  const found = await missing({ sender: {}, senderFrame: { url: 'app://photobook/' } }, 'session')
  expect(found).toEqual(['a'])
  expect(opened).toEqual([])
})
