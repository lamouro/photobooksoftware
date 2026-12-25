import {
  type Part,
  type Problem,
  type Provider,
  ProviderError,
  type Question,
  readJson,
  type Reply,
} from './provider.ts'

const address = 'http://127.0.0.1:11434/api'
const longestWait = 30 * 60 * 1000
const roomForWords = 16_384
const cloudName = /[:-]cloud$/i
const problems: Record<number, Problem> = { 404: 'noModel', 429: 'busy' }

const fieldOf = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null
    ? Object.getOwnPropertyDescriptor(value, name)?.value
    : undefined
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

async function send(
  fetch: typeof globalThis.fetch,
  name: 'chat' | 'show' | 'tags',
  body?: object,
): Promise<unknown> {
  try {
    const reply = await fetch(`${address}/${name}`, {
      ...(body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(longestWait),
    })
    if (reply.ok) return readJson(await reply.text())?.value
    const problem = reply.status >= 500 ? 'busy' : (problems[reply.status] ?? 'refused')
    throw new ProviderError(problem, { mayRetry: problem === 'busy' })
  } catch (error) {
    if (error instanceof ProviderError) throw error
    const isLate = error instanceof Error && error.name === 'TimeoutError'
    throw new ProviderError('noConnection', { mayRetry: !isLate })
  }
}

async function runsHere(fetch: typeof globalThis.fetch, model: string): Promise<boolean> {
  if (!model || cloudName.test(model)) return false
  const about = await send(fetch, 'show', { model })
  const abilities = listOf(fieldOf(about, 'capabilities'))
  return (
    !fieldOf(about, 'remote_host') &&
    ['completion', 'vision'].every((each) => abilities.includes(each))
  )
}

export async function localModels(fetch: typeof globalThis.fetch): Promise<string[]> {
  const names = listOf(fieldOf(await send(fetch, 'tags'), 'models'))
    .map((model) => fieldOf(model, 'name'))
    .filter((name) => typeof name === 'string')
  const here = await Promise.all(names.map((name) => runsHere(fetch, name)))
  return names.filter((_name, index) => here[index])
}

function messagesOf({ system, parts, schema }: Question) {
  const messages: { role: string; content: string; images?: string[] }[] = [
    {
      role: 'system',
      content: `${system}\n\nAnswer only with JSON that follows this schema: ${JSON.stringify(schema)}`,
    },
  ]
  const add = (part: Part) => {
    if ('text' in part) messages.push({ role: 'user', content: part.text })
    else messages.at(-1)!.images = [Buffer.from(part.picture.bytes).toString('base64')]
  }
  parts.forEach(add)
  return messages
}

export function ollama(model: string, fetch: typeof globalThis.fetch): Provider {
  async function chat(messages: object[], rest: object): Promise<unknown> {
    if (!(await runsHere(fetch, model))) throw new ProviderError('noModel')
    return send(fetch, 'chat', { model, messages, stream: false, think: false, ...rest })
  }
  return {
    ask: async (_model, question): Promise<Reply> => {
      const reply = await chat(messagesOf(question), {
        format: question.schema,
        options: { num_ctx: roomForWords, num_predict: question.mostTokens },
      })
      const content = fieldOf(fieldOf(reply, 'message'), 'content')
      const isWhole = fieldOf(reply, 'done_reason') === 'stop' && typeof content === 'string'
      const found = isWhole && readJson(content)
      return found
        ? { ending: 'answered', value: found.value, usage: [] }
        : { ending: 'unclear', usage: [] }
    },
    test: async () => {
      await chat([{ role: 'user', content: 'Reply with OK.' }], { options: { num_predict: 20 } })
      return []
    },
    models: () => Promise.resolve([]),
  }
}
