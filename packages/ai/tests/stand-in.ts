import sharp from 'sharp'
import type { Picture } from '../src/index.ts'

type Block = { type: string; text?: string; source?: { data: string } }
export type Request = {
  model: string
  max_tokens: number
  system?: string
  messages: { role: string; content: string | Block[] }[]
  output_config: { effort: string; format?: { schema: { properties: Record<string, unknown> } } }
  fallbacks?: unknown
}
export type Sent = { url: string; headers: Headers; body: Request | null; redirect: unknown }
type Answer = Response | Error | ((request: Request) => Response | Promise<Response>)

const blocksOf = ({ messages }: Request): Block[] => {
  const content = messages[0]?.content
  return Array.isArray(content) ? content : []
}
export const photosIn = (request: Request): number =>
  blocksOf(request).filter(({ type }) => type === 'image').length

async function usageFor(request: Request, reply: string) {
  const sizes = await Promise.all(
    blocksOf(request).flatMap(({ source }) =>
      source ? [sharp(Buffer.from(source.data, 'base64')).metadata()] : [],
    ),
  )
  const pictures = sizes.reduce(
    (sum, { width, height }) => sum + Math.ceil(width / 28) * Math.ceil(height / 28),
    0,
  )
  const text = [request.system, ...blocksOf(request).map((block) => block.text)].join('').length
  return {
    input_tokens: pictures + Math.round(text / 3.4) + 420,
    output_tokens: Math.round(reply.length / 3.6) + 100,
  }
}

export const message = (
  request: Request,
  { text = '', stop = 'end_turn', usage = {}, content = [{ type: 'text', text }] as object[] },
) =>
  Response.json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: request.model,
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, ...content],
    stop_reason: stop,
    usage: { input_tokens: 1000, output_tokens: 100, ...usage },
  })

export const answerWith = (value: (request: Request) => unknown) => async (request: Request) => {
  const text = JSON.stringify(value(request))
  return message(request, { text, usage: await usageFor(request, text) })
}

export const failure = (status: number, type: string, headers: Record<string, string> = {}) =>
  Response.json({ type: 'error', error: { type, message: 'Secret words' } }, { status, headers })

export function standIn(answers: Answer[]) {
  const sent: Sent[] = []
  const fetch: typeof globalThis.fetch = async (url, init) => {
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Request) : null
    sent.push({
      url: url instanceof Request ? url.url : url.toString(),
      headers: new Headers(init?.headers),
      body,
      redirect: init?.redirect,
    })
    const answer = answers.length > 1 ? answers.shift() : answers[0]
    if (answer instanceof Error) throw answer
    if (typeof answer === 'function' && body) return answer(body)
    if (answer instanceof Response) return answer.clone()
    throw new Error('Nothing to answer')
  }
  return { fetch, sent }
}

export async function picture(width = 1024, height = 768): Promise<Picture> {
  const bytes = await sharp({ create: { width, height, channels: 3, background: '#486' } })
    .jpeg()
    .toBuffer()
  return { bytes, width, height }
}

export const captionsFor = (request: Request, change: object = {}) => ({
  items: Array.from({ length: photosIn(request) }, (_, index) => ({
    number: index + 1,
    options: [
      'The last light of the day settles over the water while the tide goes out.',
      'Everyone slows down for a moment to watch the waves come back in.',
      'Salt air, bare feet and a long walk home along the empty beach.',
    ].map((text) => ({ text, mentions: [] })),
    confidence: 'sure',
    ...change,
  })),
})
