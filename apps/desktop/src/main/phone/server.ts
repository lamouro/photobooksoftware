import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm, utimes } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { BlockList } from 'node:net'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { product } from '@photobook/core'
import { identify, windowsName } from '@photobook/photos'
import type { SkipReason } from '../../shared/photos.ts'
import tokens from '../../renderer/tokens.css?raw'
import { same } from '../google/loopback.ts'
import type { HomeNetwork } from './networks.ts'
import template from './page.html?raw'

type Refusal = Extract<SkipReason, 'empty' | 'not-a-photo' | 'video' | 'document' | 'too-large'>
type Limits = { file: number; total: number; count: number; idle: number; silence: number }
type Options = {
  network: HomeNetwork
  folder: string
  limits: Limits
  onConnected: () => void
  onPhoto: (path: string) => void
  onRefused: (name: string, reason: Refusal) => void
  onIdle: () => void
}
export type PhonePage = { link: string; close: () => void }

const megabyte = 1024 ** 2
export const usualLimits: Limits = {
  file: 256 * megabyte,
  total: 20 * 1024 * megabyte,
  count: 2000,
  idle: 15 * 60_000,
  silence: 60_000,
}
const headSize = 4096
const longestName = 120
const connections = 8
const statusOf = { empty: 415, 'not-a-photo': 415, video: 415, document: 415, 'too-large': 413 }
const photoEnding = /\.(?:jpe?g|png|webp|hei[cf]|tiff?|avif|bmp|gif|dng)$/i
const random = () => randomBytes(16).toString('base64url')
const usedPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${product.name}</title><p>This link was already used. Press New code in ${product.name} on the PC, then scan again.</p></html>`

function nameOf({ headers }: IncomingMessage): string {
  const given = String(headers['x-photo-name'] ?? '')
  let name = ''
  try {
    name = decodeURIComponent(given)
  } catch {
    name = given
  }
  return windowsName(name.slice(-longestName)) || 'Photo'
}

function cookieOf({ headers }: IncomingMessage): string {
  return /(?:^|; )phone=([\w-]+)/.exec(headers.cookie ?? '')?.[1] ?? ''
}

function send(
  reply: ServerResponse,
  status: number,
  body = '',
  headers: Record<string, string> = {},
): void {
  reply.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'",
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  reply.end(body)
}

export async function openPhonePage(options: Options): Promise<PhonePage> {
  const { network, folder, limits, onConnected, onPhoto, onRefused } = options
  const code = random()
  const home = new BlockList()
  home.addSubnet(network.address, network.prefix, 'ipv4')
  let origin = ''
  let ticket = ''
  let count = 0
  let total = 0

  const server = createServer(
    { requestTimeout: 0, headersTimeout: 10_000, connectionsCheckingInterval: 1000 },
    (request, reply) => void answer(request, reply).catch(() => request.destroy()),
  )
  server.maxConnections = connections
  server.timeout = limits.silence
  server.on('connection', (socket) => {
    if (!home.check(socket.remoteAddress ?? '')) socket.destroy()
  })
  const close = () => {
    clearTimeout(idle)
    server.close()
    server.closeAllConnections()
  }
  const idle = setTimeout(() => {
    close()
    options.onIdle()
  }, limits.idle)

  function sendPage(reply: ServerResponse): void {
    const nonce = random()
    const page = template
      .replaceAll('{nonce}', nonce)
      .replaceAll('{product}', product.name)
      .replace('{tokens}', () => tokens)
      .replace('{largest}', String(limits.file))
    send(reply, 200, page, {
      'Content-Security-Policy': [
        "default-src 'none'",
        `script-src 'nonce-${nonce}'`,
        `style-src 'nonce-${nonce}'`,
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join('; '),
      'Set-Cookie': `phone=${ticket}; HttpOnly; SameSite=Strict; Path=/`,
    })
  }

  async function save(request: IncomingMessage, number: number): Promise<Refusal | null> {
    const inside = join(folder, String(number))
    const name = nameOf(request)
    const arriving = join(inside, 'arriving')
    let head = Buffer.alloc(0)
    let kind: ReturnType<typeof identify>
    let refusal: Refusal | null = null
    let size = 0
    const look = () => {
      kind = identify(head)
      if (!kind) refusal = head.length ? 'not-a-photo' : 'empty'
      else if (kind === 'video' || kind === 'document') refusal = kind
      return refusal ? [] : [head]
    }
    async function* checked(chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
      let isKnown = false
      for await (const chunk of chunks) {
        idle.refresh()
        size += chunk.length
        total += chunk.length
        if (size > limits.file || total > limits.total) {
          refusal = 'too-large'
          return
        }
        if (!isKnown) {
          head = Buffer.concat([head, chunk])
          if (head.length < headSize) continue
          isKnown = true
          yield* look()
        } else if (!refusal) yield chunk
      }
      if (!isKnown) yield* look()
    }
    await mkdir(inside, { recursive: true })
    try {
      await pipeline(request, checked, createWriteStream(arriving, { flags: 'wx' }))
      if (refusal) {
        onRefused(name, refusal)
        await rm(inside, { recursive: true, force: true })
        return refusal
      }
      const path = join(
        inside,
        photoEnding.test(name) ? name : `${name}.${kind === 'jpeg' ? 'jpg' : kind}`,
      )
      await rename(arriving, path)
      const time = new Date(Number(request.headers['x-photo-time'] ?? NaN))
      if (!Number.isNaN(time.getTime())) await utimes(path, time, time)
      onPhoto(path)
      return null
    } catch (error) {
      await rm(inside, { recursive: true, force: true })
      throw error
    }
  }

  async function answer(request: IncomingMessage, reply: ServerResponse): Promise<void> {
    const { method, url = '', headers } = request
    if (`http://${headers.host}` !== origin) return send(reply, 404)
    const isKnown = ticket !== '' && same(cookieOf(request), ticket)
    if (method === 'GET' && same(url, `/${code}`)) {
      if (ticket && !isKnown) return send(reply, 410, usedPage)
      idle.refresh()
      if (!ticket) {
        ticket = random()
        onConnected()
      }
      return sendPage(reply)
    }
    if (method !== 'POST' || url !== '/photos' || !isKnown) {
      return send(reply, 404, '', { Connection: 'close' })
    }
    idle.refresh()
    const size = Number(headers['content-length'] ?? 0)
    if (size > limits.file) {
      onRefused(nameOf(request), 'too-large')
      return send(reply, 413, '', { Connection: 'close' })
    }
    if (count >= limits.count || total + size > limits.total) {
      return send(reply, 429, '', { Connection: 'close' })
    }
    count += 1
    const status = await save(request, count).then(
      (refusal) => (refusal ? statusOf[refusal] : 204),
      (error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOSPC') return 507
        throw error
      },
    )
    return send(reply, status)
  }

  try {
    server.listen(0, network.address)
    await once(server, 'listening')
  } catch (error) {
    close()
    throw error
  }
  const address = server.address()
  if (typeof address !== 'object' || !address) throw new Error('No local address')
  origin = `http://${network.address}:${address.port}`
  return { link: `${origin}/${code}`, close }
}
