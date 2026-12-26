import Anthropic, { APIConnectionError, APIError } from '@anthropic-ai/sdk'
import { isNumber } from '@photobook/core'
import { type ModelId, modelIds, models, type Usage } from './models.ts'
import {
  type Part,
  type Problem,
  type Provider,
  ProviderError,
  readJson,
  type Reply,
} from './provider.ts'

type Message = Anthropic.Beta.BetaMessage
type Block = Anthropic.Beta.BetaContentBlockParam

const address = 'https://api.anthropic.com'
const longestWait = 5 * 60 * 1000

const problems: Record<number, Problem> = {
  400: 'refused',
  401: 'wrongKey',
  402: 'noCredit',
  403: 'notAllowed',
  404: 'noModel',
  413: 'refused',
  429: 'tooMany',
}

function waitOf(headers: Headers | undefined): number | null {
  const exact = Number(headers?.get('retry-after-ms'))
  if (exact > 0) return exact
  const asked = headers?.get('retry-after')
  if (!asked) return null
  const wait = Number.isNaN(Number(asked)) ? Date.parse(asked) - Date.now() : Number(asked) * 1000
  return wait > 0 ? wait : null
}

function explain(error: unknown): ProviderError {
  if (error instanceof APIConnectionError) {
    return new ProviderError('noConnection', { mayRetry: true })
  }
  if (!(error instanceof APIError) || !error.status) return new ProviderError('refused')
  const problem = error.status >= 500 ? 'busy' : (problems[error.status] ?? 'refused')
  return new ProviderError(problem, {
    wait: waitOf(error.headers),
    mayRetry:
      (problem === 'busy' || problem === 'tooMany') &&
      error.headers?.get('x-should-retry') !== 'false',
  })
}

const isCount = isNumber(0)

function usageOf(asked: ModelId, { usage, model }: Message): Usage[] | null {
  const given = usage as typeof usage | undefined
  const steps = given?.iterations?.length ? given.iterations : [{ ...usage, model }]
  const used = steps.map((step) => ({
    model: ('model' in step && step.model) || asked,
    input:
      step.input_tokens +
      (step.cache_creation_input_tokens ?? 0) +
      (step.cache_read_input_tokens ?? 0),
    output: step.output_tokens,
  }))
  return used.every(({ input, output }) => isCount(input) && isCount(output)) ? used : null
}

function read(asked: ModelId, message: Message): Reply {
  const usage = usageOf(asked, message)
  if (message.stop_reason === 'refusal') return { ending: 'declined', usage }
  const last = message.content.findLast((block) => block.type === 'text')
  const found = message.stop_reason === 'end_turn' && readJson(last?.text)
  return found ? { ending: 'answered', value: found.value, usage } : { ending: 'unclear', usage }
}

const blockOf = (part: Part): Block =>
  'text' in part
    ? { type: 'text', text: part.text }
    : {
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/jpeg',
          data: Buffer.from(part.picture.bytes).toString('base64'),
        },
      }

const testTokens = { input: 100, output: 500 }

const fallbacks = (model: ModelId) =>
  models[model].hasFallbacks
    ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
    : {}

export function claude(key: string, fetch: typeof globalThis.fetch): Provider {
  const attempt = async <T>(work: (client: Anthropic) => Promise<T>): Promise<T> => {
    try {
      return await work(
        new Anthropic({
          apiKey: key,
          baseURL: address,
          webhookKey: null,
          fetch,
          fetchOptions: { redirect: 'error' },
          maxRetries: 0,
          timeout: longestWait,
          logLevel: 'off',
          openTelemetry: false,
        }),
      )
    } catch (error) {
      throw explain(error)
    }
  }
  return {
    ask: (model, { system, parts, schema, effort, mostTokens }) =>
      attempt(async ({ beta }) =>
        read(
          model,
          await beta.messages.create({
            model,
            max_tokens: mostTokens,
            system,
            messages: [{ role: 'user', content: parts.map(blockOf) }],
            output_config: { effort, format: { type: 'json_schema', schema } },
            ...fallbacks(model),
          }),
        ),
      ),
    test: (model) =>
      attempt(
        async ({ beta }) =>
          usageOf(
            model,
            await beta.messages.create({
              model,
              max_tokens: testTokens.output,
              messages: [{ role: 'user', content: 'Reply with OK.' }],
              output_config: { effort: 'low' },
              ...fallbacks(model),
            }),
          ) ?? [{ model, ...testTokens }],
      ),
    models: () =>
      attempt(async (client) => {
        const found = new Set<string>()
        for await (const { id, lifecycle } of client.models.list()) {
          if (lifecycle !== 'retired') found.add(id)
        }
        return modelIds.filter((id) => found.has(id))
      }),
  }
}
