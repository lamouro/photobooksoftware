import { type Book, createBook, includedProfiles, makeSpec } from '@photobook/core'
import { expect, test, vi } from 'vitest'
import { temporaryFolder } from '../../../tests/books/testing.ts'
import { aiChannels, type AiResult, type AiState } from '../../shared/ai.ts'
import { answerAi } from './requests.ts'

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

const answer = {
  items: Array.from({ length: 8 }, (_, index) => ({
    number: index + 1,
    options: ['By the lake', 'Long days', 'Home again'].map((text) => ({ text, mentions: [] })),
    confidence: 'sure',
  })),
}
const wording = { style: 'plain', length: 'one', language: 'English', notes: '', examples: [] }
const chapters = Array.from({ length: 16 }, (_, index) => ({
  id: `chapter${index}`,
  name: '',
  from: '2026-07-01',
  to: '2026-07-02',
  photoIds: [],
}))

const reply = () =>
  Response.json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-6',
    content: [{ type: 'text', text: JSON.stringify(answer) }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 100_000, output_tokens: 5000 },
  })
const request = { task: { kind: 'chapters', chapters, wording }, startOver: false }

function answerFor(book: Book, isOffline: () => boolean): void {
  answerAi(
    { own: () => ({ book, photos: { read: () => undefined } }) } as never,
    { write: () => {} } as never,
    { folder: temporaryFolder(), isOffline },
  )
}

const newBook = () =>
  createBook(
    makeSpec({
      size: '8x10',
      cover: 'softcover',
      paper: 'standard',
      profile: includedProfiles[0]!,
    }),
  )

async function runTwoBatches(duringFirst: () => Promise<unknown>, start = {}) {
  let isOffline = false
  answerFor(newBook(), () => isOffline)
  await ask('pasteKey')
  await ask('change', start)
  let sent = 0
  vi.stubGlobal('fetch', async () => {
    sent += 1
    if (sent === 1) isOffline = (await duringFirst()) === 'offline'
    return reply()
  })
  try {
    const { ending, suggestions } = (await ask('run', 'session', request)) as AiResult
    return { sent, ending, kept: suggestions.length }
  } finally {
    vi.unstubAllGlobals()
  }
}

test('a run follows the limit, the key and the connection as they are now', async () => {
  const stopped = { sent: 1, kept: 8 }
  expect(await runTwoBatches(() => ask('change', { limit: 0.1 }))).toEqual({
    ...stopped,
    ending: 'limit',
  })
  expect(await runTwoBatches(() => ask('removeKey'))).toEqual({ ...stopped, ending: 'noKey' })
  expect(await runTwoBatches(() => Promise.resolve('offline'))).toEqual({
    ...stopped,
    ending: 'offline',
  })
  expect(await runTwoBatches(() => ask('change', { limit: null }), { limit: 0.1 })).toEqual({
    sent: 2,
    kept: 16,
    ending: 'finished',
  })
})

test('a run stays with the service it started with', async () => {
  answerFor(newBook(), () => false)
  await ask('pasteKey')
  await ask('change', { service: 'ollama', localModel: 'gemma3', hasAgreedLocally: true })
  const asked: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const { hostname, pathname } = new URL(input instanceof Request ? input.url : input)
    asked.push(hostname)
    if (pathname === '/api/show') return Response.json({ capabilities: ['completion', 'vision'] })
    if (pathname !== '/api/chat') return reply()
    await ask('change', { service: 'claude' })
    return Response.json({ message: { content: JSON.stringify(answer) }, done_reason: 'stop' })
  })
  const { ending, suggestions } = (await ask('run', 'session', request)) as AiResult
  vi.unstubAllGlobals()
  expect({ ending, kept: suggestions.length }).toEqual({ ending: 'finished', kept: 16 })
  expect(new Set(asked)).toEqual(new Set(['127.0.0.1']))
})

test('a reply without token counts never lowers what was spent', async () => {
  answerFor(newBook(), () => false)
  await ask('pasteKey')
  const spent = async () => {
    const { spentOnBook, spentThisMonth } = (await ask('state', 'session')) as AiState
    return [spentOnBook, spentThisMonth] as const
  }
  const totals = [await spent()]
  for (const usage of [{ input_tokens: 100_000, output_tokens: 5000 }, {}]) {
    vi.stubGlobal('fetch', async () =>
      Response.json({ ...((await reply().json()) as object), usage }),
    )
    await ask('run', 'session', request)
    totals.push(await spent())
    await ask('test')
    totals.push(await spent())
  }
  vi.unstubAllGlobals()
  const [books, months] = [totals.map(([book]) => book), totals.map(([, month]) => month)]
  expect(months).toEqual([...new Set(months)].toSorted((a, b) => a - b))
  expect(books).toEqual(books.toSorted((a, b) => a - b))
  expect(new Set(books).size).toBe(3)
})
