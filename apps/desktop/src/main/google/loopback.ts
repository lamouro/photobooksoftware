import { timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { product } from '@photobook/core'

type Loopback = { redirect: string; answer: Promise<URLSearchParams>; close: () => void }

const page = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${product.name}</title><p>You can close this page and go back to ${product.name}.</p></html>`

export function same(given: string | null, wanted: string): boolean {
  const [a, b] = [Buffer.from(given ?? ''), Buffer.from(wanted)]
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function listen(state: string): Promise<Loopback> {
  const { promise: answer, resolve } = Promise.withResolvers<URLSearchParams>()
  let redirect = ''
  const server = createServer(({ method, url = '', headers }, reply) => {
    const given = URL.canParse(url, redirect) ? new URL(url, redirect) : undefined
    const isAnswer =
      method === 'GET' &&
      given?.origin === redirect &&
      `http://${headers.host}` === redirect &&
      given.pathname === '/' &&
      same(given.searchParams.get('state'), state)
    reply.writeHead(isAnswer ? 200 : 404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'",
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      Connection: 'close',
    })
    if (!isAnswer) {
      reply.end()
      return
    }
    server.close()
    reply.end(page, () => resolve(given.searchParams))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (typeof address !== 'object' || !address) throw new Error('No local address')
  redirect = `http://127.0.0.1:${address.port}`
  return {
    redirect,
    answer,
    close: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}
