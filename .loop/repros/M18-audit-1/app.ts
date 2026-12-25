import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handlers } from './electron.ts'
import { createBook, includedProfiles, makeSpec } from '@photobook/core'
import { afterEach, vi } from 'vitest'
import { answerAi } from '../../../apps/desktop/src/main/ai/requests.ts'
import { aiChannels, type AiResult } from '../../../apps/desktop/src/shared/ai.ts'

const folder = mkdtempSync(join(tmpdir(), 'ai-'))
afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
  vi.unstubAllGlobals()
})

const sender = { once: () => {}, off: () => {}, send: () => {}, isDestroyed: () => false }
export const ask = (channel: keyof typeof aiChannels, ...values: unknown[]) =>
  handlers.get(aiChannels[channel])!(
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

export async function runTwoBatches(duringFirst: () => Promise<unknown>) {
  const [profile] = includedProfiles
  const book = createBook(
    makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: profile! }),
  )
  answerAi(
    { own: () => ({ book, photos: { read: () => undefined } }) } as never,
    { write: () => {} } as never,
    { folder, isOffline: () => false },
  )
  await ask('pasteKey')
  let sent = 0
  vi.stubGlobal('fetch', async () => {
    sent += 1
    if (sent === 1) await duringFirst()
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-6',
      content: [{ type: 'text', text: JSON.stringify(answer) }],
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
  const task = { kind: 'chapters', chapters, wording }
  const result = (await ask('run', 'session', { task, startOver: false })) as AiResult
  return { sent, ending: result.ending, kept: result.suggestions.length }
}
