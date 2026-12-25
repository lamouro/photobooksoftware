import { createBook, includedProfiles, makeSpec } from '@photobook/core'
import { expect, test, vi } from 'vitest'
import { answerAi } from '../../../apps/desktop/src/main/ai/requests.ts'
import { aiChannels } from '../../../apps/desktop/src/shared/ai.ts'
import { temporaryFolder } from '../../../apps/desktop/tests/books/testing.ts'

type Work = (event: object, ...values: unknown[]) => Promise<unknown>
const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, unknown>() }))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, work: unknown) => handlers.set(channel, work) },
  BrowserWindow: { getAllWindows: () => [] },
  clipboard: { readText: () => ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-') },
  shell: {},
  safeStorage: {
    isAsyncEncryptionAvailable: () => Promise.resolve(true),
    encryptStringAsync: (text: string) => Promise.resolve(Buffer.from(text)),
    decryptStringAsync: (bytes: Buffer) =>
      Promise.resolve({ result: bytes.toString(), shouldReEncrypt: false }),
  },
}))

const sender = { once: () => {}, off: () => {}, send: () => {}, isDestroyed: () => false }
const ask = (channel: keyof typeof aiChannels, ...values: unknown[]) =>
  (handlers.get(aiChannels[channel]) as Work)(
    { sender, senderFrame: { url: 'app://photobook/index.html' } },
    ...values,
  )
const answer = JSON.stringify({
  items: Array.from({ length: 8 }, (_, index) => ({
    number: index + 1,
    options: ['By the lake', 'Long days', 'Home again'].map((text) => ({ text, mentions: [] })),
    confidence: 'sure',
  })),
})

test('a run started on this PC never goes on at a paid service on the internet', async () => {
  const profile = includedProfiles[0]!
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile })
  const book = createBook(spec)
  answerAi(
    { own: () => ({ book, photos: { read: () => undefined } }) } as never,
    { write: () => {} } as never,
    { folder: temporaryFolder(), isOffline: () => false },
  )
  await ask('pasteKey')
  await ask('change', { service: 'ollama', localModel: 'gemma3', hasAgreedLocally: true })
  const asked = new Set<string>()
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const { hostname, pathname } = new URL(input instanceof Request ? input.url : input)
    asked.add(hostname)
    if (pathname === '/api/show') return Response.json({ capabilities: ['completion', 'vision'] })
    if (pathname === '/api/chat') {
      await ask('change', { service: 'claude' })
      return Response.json({ message: { content: answer }, done_reason: 'stop' })
    }
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-6',
      content: [{ type: 'text', text: answer }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 100_000, output_tokens: 5000 },
    })
  })
  const chapters = Array.from({ length: 16 }, (_, index) => ({
    id: `chapter${index}`,
    name: '',
    from: '2026-07-01',
    to: '2026-07-02',
    photoIds: [],
  }))
  const wording = { style: 'plain', length: 'one', language: 'English', notes: '', examples: [] }
  const request = { task: { kind: 'chapters', chapters, wording }, startOver: false }
  expect(await ask('estimate', 'session', request)).toMatchObject({ cost: 0 })
  await ask('run', 'session', request)
  vi.unstubAllGlobals()
  expect([...asked]).toEqual(['127.0.0.1'])
})
