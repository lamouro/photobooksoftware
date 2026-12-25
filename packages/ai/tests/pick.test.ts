import type { Id } from '@photobook/core'
import { expect, test } from 'vitest'
import { claude } from '../src/claude.ts'
import {
  estimateCost,
  isTask,
  runTask,
  type Suggestion,
  type Task,
  usualPickModel,
} from '../src/index.ts'
import { ollama } from '../src/ollama.ts'
import { answerWith, failure, photosIn, picture, standIn } from './stand-in.ts'

const task = (count: number): Task => ({
  kind: 'pick',
  photoIds: Array.from({ length: count }, (_, index) => `p${index}`),
})
const scores = answerWith((request) => ({
  items: Array.from({ length: photosIn(request) }, (_, index) => ({
    number: index + 1,
    score: 10 * index,
    reason: 'Good light on the water',
  })),
}))

async function pick(count: number, answers: Parameters<typeof standIn>[0], limit = 100) {
  const { fetch, sent } = standIn(answers)
  const small = await picture()
  const found: Suggestion[] = []
  let spent = 0
  const { ending } = await runTask({
    task: task(count),
    model: usualPickModel,
    provider: claude('test-key', fetch),
    picture: (_id: Id) => Promise.resolve(small),
    budget: () => limit - spent,
    onSpent: (cost) => {
      spent += cost
    },
    onSuggestions: (some) => found.push(...some),
    onProgress: () => {},
    signal: new AbortController().signal,
    sleep: () => Promise.resolve(),
  })
  return { ending, found, sent, spent }
}

test('any number of photos is scored in batches of 8 with Claude Haiku', async () => {
  const { ending, found, sent, spent } = await pick(250, [scores])
  expect(ending).toBe('finished')
  expect(sent).toHaveLength(32)
  expect(new Set(sent.map(({ body }) => body?.model))).toEqual(new Set(['claude-haiku-5-5']))
  expect(found).toHaveLength(250)
  expect(found[1]).toEqual({
    kind: 'choice',
    photoId: 'p1',
    score: 10,
    reason: 'Good light on the water',
  })
  const size = { width: 1024, height: 683 }
  const estimate = estimateCost(usualPickModel, task(250), () => size)
  expect(estimate).toBeGreaterThan(spent / 4)
  expect(estimate).toBeLessThan(0.2)
})

test('the request has no sampling values, no thinking setting and no fallback', async () => {
  const { sent } = await pick(1, [scores])
  const { body, headers } = sent[0]!
  expect(body?.output_config).toMatchObject({ effort: 'medium', format: { type: 'json_schema' } })
  for (const key of ['thinking', 'temperature', 'top_p', 'top_k', 'fallbacks']) {
    expect(body).not.toHaveProperty(key)
  }
  expect(headers.get('anthropic-beta')).toBeNull()
})

test('a run that breaks halfway keeps the scores so far', async () => {
  const { ending, found } = await pick(20, [scores, failure(402, 'billing_error')])
  expect(ending).toBe('noCredit')
  expect(found).toHaveLength(8)
  const limited = await pick(40, [scores], 0.0004)
  expect(limited.ending).toBe('limit')
  expect(limited.found.length).toBeLessThan(40)
})

test('a pick needs a list of photos and nothing else', () => {
  expect(isTask(task(5000))).toBe(true)
  expect(isTask({ kind: 'pick' })).toBe(false)
  expect(isTask({ kind: 'pick', photoIds: [5] })).toBe(false)
})

test('a model on this PC picks too, and nothing leaves the PC', async () => {
  const addresses: string[] = []
  const found: Suggestion[] = []
  const items = [{ number: 1, score: 70, reason: 'Everyone is laughing' }]
  const fetch: typeof globalThis.fetch = (address) => {
    const url = address instanceof Request ? address.url : address.toString()
    addresses.push(url)
    return Promise.resolve(
      Response.json(
        url.endsWith('/show')
          ? { capabilities: ['completion', 'vision'] }
          : { message: { content: JSON.stringify({ items }) }, done: true, done_reason: 'stop' },
      ),
    )
  }
  const small = await picture()
  await runTask({
    task: task(1),
    model: usualPickModel,
    provider: ollama('sees:latest', fetch),
    picture: () => Promise.resolve(small),
    budget: () => Infinity,
    onSpent: (cost) => expect(cost).toBe(0),
    onSuggestions: (some) => found.push(...some),
    onProgress: () => {},
    signal: new AbortController().signal,
    sleep: () => Promise.resolve(),
  })
  expect(found).toEqual([
    { kind: 'choice', photoId: 'p0', score: 70, reason: 'Everyone is laughing' },
  ])
  expect(new Set(addresses.map((address) => new URL(address).hostname))).toEqual(
    new Set(['127.0.0.1']),
  )
})
