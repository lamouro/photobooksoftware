import { get, Server } from 'node:http'
import { networkInterfaces } from 'node:os'
import { setTimeout } from 'node:timers/promises'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { client, startStandIn } from '../../../tests/google/stand-in.ts'
import { listen } from './loopback.ts'
import { signIn } from './sign-in.ts'

afterEach(() => vi.restoreAllMocks())

const ask = (address: string) =>
  new Promise<number | string | undefined>((resolve) => {
    get(address, { timeout: 2000 }, (reply) => {
      reply.resume()
      resolve(reply.statusCode)
    })
      .on('timeout', () => resolve('timeout'))
      .on('error', (error: NodeJS.ErrnoException) => resolve(error.code))
  })

test('the sign-in address is on this PC only, on a random port, and closes after its one answer', async () => {
  const listening = vi.spyOn(Server.prototype, 'listen')
  const first = await listen('state')
  const second = await listen('state')
  onTestFinished(second.close)
  expect(listening.mock.calls).toEqual([
    [0, '127.0.0.1'],
    [0, '127.0.0.1'],
  ])
  expect(first.redirect).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
  expect(first.redirect).not.toBe(second.redirect)

  const { port } = new URL(first.redirect)
  const others = Object.values(networkInterfaces())
    .flatMap((all) => all ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
  for (const { address } of others) expect(await ask(`http://${address}:${port}/`)).not.toBe(200)

  expect(await ask(`${first.redirect}/?state=wrong&code=stolen`)).toBe(404)
  expect(await ask(`${first.redirect}/?state=state&code=right`)).toBe(200)
  expect((await first.answer).get('code')).toBe('right')
  expect(await ask(`${first.redirect}/?state=state&code=again`)).toBe('ECONNREFUSED')
})

test('the sign-in address exists only while someone signs in', async () => {
  const google = await startStandIn([])
  onTestFinished(google.close)
  const listening = vi.spyOn(Server.prototype, 'listen')
  let redirect = ''
  let isOffline = true
  const stop = new AbortController()
  const net = {
    fetch: google.fetch,
    sleep: (time: number, signal: AbortSignal) => setTimeout(time, undefined, { signal }),
    open: async (address: string) => {
      redirect = new URL(address).searchParams.get('redirect_uri') ?? ''
      expect(await ask(redirect)).toBe(404)
      if (!stop.signal.aborted && google.opened.length) stop.abort()
      else await google.visit(address)
    },
    isOffline: () => isOffline,
  }
  await expect(signIn(client, net, stop.signal)).rejects.toThrow()
  expect(listening).not.toHaveBeenCalled()

  isOffline = false
  await signIn(client, net, stop.signal)
  expect(listening).toHaveBeenCalledTimes(1)
  expect(await ask(redirect)).toBe('ECONNREFUSED')

  await expect(signIn(client, net, stop.signal)).rejects.toThrow()
  expect(await ask(redirect)).toBe('ECONNREFUSED')
})
