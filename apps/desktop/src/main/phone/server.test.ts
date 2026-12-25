import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { type ClientRequest, request, Server } from 'node:http'
import { basename, join } from 'node:path'
import sharp from 'sharp'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { temporaryFolder } from '../../../tests/books/testing.ts'
import { homeNetworks } from './networks.ts'
import { openPhonePage, usualLimits } from './server.ts'

type Asked = {
  method?: string
  headers?: Record<string, string>
  body?: Uint8Array | string
  from?: string
  start?: (sent: ClientRequest) => void
}
type Reply = { status: number | string; headers: Record<string, unknown>; body: string }

const samples = join(import.meta.dirname, '../../../../../packages/photos/samples')
const heic = readFileSync(join(samples, '1200x900-turn3-8bit-srgb.heic'))
const jpeg = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#486' } })
  .jpeg()
  .toBuffer()

afterEach(() => vi.restoreAllMocks())

const ask = (address: string, { method = 'GET', headers = {}, body, from, start }: Asked = {}) =>
  new Promise<Reply>((resolve) => {
    const sent = request(
      address,
      { method, headers, agent: false, ...(from && { localAddress: from }) },
      (reply) => {
        let text = ''
        reply.setEncoding('utf8')
        reply.on('data', (chunk: string) => {
          text += chunk
        })
        reply.on('end', () =>
          resolve({ status: reply.statusCode ?? 0, headers: reply.headers, body: text }),
        )
      },
    )
    sent.on('error', (error: NodeJS.ErrnoException) =>
      resolve({ status: error.code ?? '', headers: {}, body: '' }),
    )
    if (start) start(sent)
    else sent.end(body)
  })

const at = (address: string, internal = false, family: 'IPv4' | 'IPv6' = 'IPv4') =>
  ({ address, internal, family, cidr: `${address}/24`, netmask: '', mac: '' }) as never
const sum = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

async function open(limits: Partial<typeof usualLimits> = {}, prefix = 8) {
  const folder = join(temporaryFolder(), 'arrived')
  mkdirSync(folder)
  const paths: string[] = []
  const refused: string[] = []
  const events: string[] = []
  const page = await openPhonePage({
    network: { name: 'Wi-Fi', address: '127.0.0.1', prefix },
    folder,
    limits: { ...usualLimits, ...limits },
    onConnected: () => events.push('connected'),
    onPhoto: (path) => paths.push(path),
    onRefused: (name, reason) => refused.push(`${name}: ${reason}`),
    onIdle: () => events.push('idle'),
  })
  onTestFinished(page.close)
  const { origin } = new URL(page.link)
  const enter = async () => {
    const { headers } = await ask(page.link)
    return String(headers['set-cookie']).split(';')[0] ?? ''
  }
  const send = (cookie: string, name: string, body: Uint8Array | string, more: Asked = {}) =>
    ask(`${origin}/photos`, {
      method: 'POST',
      body,
      ...more,
      headers: { cookie, 'x-photo-name': encodeURIComponent(name), ...more.headers },
    })
  const left = () =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(
      (each) => basename(each) !== each,
    )
  return { ...page, origin, enter, send, paths, refused, events, left }
}

test('only private home addresses are used, the usual Wi-Fi first', () => {
  expect(
    homeNetworks({
      'vEthernet (WSL)': [at('172.20.0.1')],
      Ethernet: [at('10.0.0.4'), at('fe80::1', false, 'IPv6')],
      'Wi-Fi': [at('192.168.1.20')],
      Loopback: [at('127.0.0.1', true)],
      Public: [at('8.8.4.4'), at('172.15.0.1'), at('172.32.0.1'), at('192.169.0.1')],
      Shared: [at('100.64.0.1'), at('169.254.3.3')],
    }).map(({ address }) => address),
  ).toEqual(['192.168.1.20', '10.0.0.4', '172.20.0.1'])
  expect(homeNetworks({})).toEqual([])
})

test('the page listens on the one chosen address, on a random port, with a new code each time', async () => {
  const listening = vi.spyOn(Server.prototype, 'listen')
  const [first, second] = [await open(), await open()]
  expect(listening.mock.calls).toEqual([
    [0, '127.0.0.1'],
    [0, '127.0.0.1'],
  ])
  expect(first.link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{22}$/)
  expect(new URL(first.link).pathname).not.toBe(new URL(second.link).pathname)
})

test('a device outside the home network gets no answer', async () => {
  const { link } = await open({}, 32)
  expect((await ask(link, { from: '127.0.0.2' })).status).not.toBe(200)
  expect((await ask(link)).status).toBe(200)
})

test('wrong codes, names and paths are refused, and a wrong try does not use up the code', async () => {
  const { link, origin, send, paths, events } = await open()
  const { pathname, port } = new URL(link)
  const flipped = pathname.slice(0, -1) + (pathname.endsWith('A') ? 'B' : 'A')
  for (const path of ['/', '/photos', flipped, `${pathname}/`, `${pathname}?x`, '/../', '/x']) {
    expect((await ask(origin + path)).status).toBe(404)
  }
  expect((await ask(link, { headers: { host: `example.com:${port}` } })).status).toBe(404)
  expect((await ask(link, { method: 'POST' })).status).toBe(404)
  expect((await send('', 'a.jpg', jpeg)).status).toBe(404)
  expect((await send('phone=guess', 'a.jpg', jpeg)).status).toBe(404)
  expect(events).toEqual([])
  expect((await ask(link)).status).toBe(200)
  expect(paths).toEqual([])
})

test('the code works for one phone only', async () => {
  const { link, enter, events } = await open()
  const cookie = await enter()
  expect((await ask(link, { headers: { cookie } })).status).toBe(200)
  const other = await ask(link)
  expect(other.status).toBe(410)
  expect(other.headers).not.toHaveProperty('set-cookie')
  expect(other.body).toContain('already used')
  expect((await ask(link, { headers: { cookie: 'phone=guess' } })).status).toBe(410)
  expect(events).toEqual(['connected'])
})

test('the page loads nothing from anywhere and keeps its cookie private', async () => {
  const { link } = await open()
  const { headers, body } = await ask(link)
  const policy = String(headers['content-security-policy'])
  expect(policy).toMatch(/^default-src 'none'; script-src 'nonce-[\w-]+'; style-src 'nonce-[\w-]+'/)
  expect(policy).toContain("connect-src 'self'")
  expect(headers['cache-control']).toBe('no-store')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expect(headers).not.toHaveProperty('access-control-allow-origin')
  expect(String(headers['set-cookie'])).toMatch(/; HttpOnly; SameSite=Strict; Path=\/$/)
  expect(body).not.toMatch(/https?:|\/\/|src=|<link|@import|url\(/)
  expect(body).not.toMatch(/\{(?:nonce|product|tokens|largest)\}/)
  expect(body).toContain('--accent: light-dark(')
  expect(body).not.toContain(new URL(link).pathname.slice(1))
})

test('a HEIC photo arrives untouched, with its name and date', async () => {
  const { enter, send, paths } = await open()
  const time = Date.now() - 86_400_000
  const { status } = await send(await enter(), 'Été 1.HEIC', heic, {
    headers: { 'x-photo-time': String(time) },
  })
  expect(status).toBe(204)
  expect(paths.map((path) => basename(path))).toEqual(['Été 1.HEIC'])
  expect(readFileSync(paths[0]!).equals(heic)).toBe(true)
  expect(Math.abs(statSync(paths[0]!).mtimeMs - time)).toBeLessThan(2000)
})

test('names cannot leave the folder or change what the file is', async () => {
  const { enter, send, paths, left } = await open()
  const cookie = await enter()
  const names = ['../../out.jpg', 'C:\\Windows\\a.jpg', '..', 'con.jpg', 'a.zip', 'a.json', '', '%']
  for (const name of names) expect((await send(cookie, name, jpeg)).status).toBe(204)
  expect(paths.map((path) => basename(path))).toEqual([
    '.._.._out.jpg',
    'C__Windows_a.jpg',
    '_.jpg',
    '_con.jpg',
    'a.zip.jpg',
    'a.json.jpg',
    'Photo.jpg',
    '%.jpg',
  ])
  expect(left()).toHaveLength(names.length)
  const long = await send(cookie, `${'x'.repeat(900)}.jpg`, jpeg)
  expect(long.status).toBe(204)
  expect(basename(paths.at(-1)!)).toHaveLength(120)
})

const box = (brand: string) =>
  Buffer.concat([
    Buffer.from([0, 0, 0, 16]),
    Buffer.from(`ftyp${brand}\0\0\0\0`),
    randomBytes(9000),
  ])
test.each([
  ['words.jpg', Buffer.from('not a photo at all'), 'not-a-photo'],
  ['program.jpg', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(20_000)]), 'not-a-photo'],
  ['archive.jpg', Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(9000)]), 'not-a-photo'],
  ['page.jpg', Buffer.from('%PDF-1.7 and more'), 'document'],
  ['drawing.jpg', Buffer.from('<svg xmlns="x"><script/></svg>'), 'document'],
  ['film.heic', box('qt  '), 'video'],
  ['nothing.jpg', Buffer.alloc(0), 'empty'],
])('%s is refused by its content', async (name, bytes, reason) => {
  const { enter, send, paths, refused, left } = await open()
  const cookie = await enter()
  expect((await send(cookie, name, bytes)).status).toBe(415)
  expect(refused).toEqual([`${name}: ${reason}`])
  expect([paths, left()]).toEqual([[], []])
  expect((await send(cookie, 'good.jpg', jpeg)).status).toBe(204)
})

test('a photo may be as large as the limit and no larger, whatever size it claims', async () => {
  const { enter, send, paths, refused, left } = await open({ file: jpeg.length })
  const cookie = await enter()
  expect((await send(cookie, 'fits.jpg', jpeg)).status).toBe(204)
  const larger = Buffer.concat([jpeg, Buffer.alloc(1)])
  const claimed = await send(cookie, 'large.jpg', '', {
    headers: { 'content-length': String(larger.length) },
  })
  expect(claimed.status).toBe(413)
  await send(cookie, 'hidden.jpg', '', {
    headers: { 'transfer-encoding': 'chunked' },
    start: (sent) => sent.end(larger),
  })
  await expect.poll(() => refused).toEqual(['large.jpg: too-large', 'hidden.jpg: too-large'])
  await expect.poll(left).toHaveLength(1)
  expect(paths).toHaveLength(1)
})

test('the number of photos and their size together are limited', async () => {
  const few = await open({ count: 2 })
  const cookie = await few.enter()
  const statuses = []
  for (const name of ['a', 'b', 'c']) statuses.push((await few.send(cookie, name, jpeg)).status)
  expect(statuses).toEqual([204, 204, 429])
  const small = await open({ total: jpeg.length * 2 })
  const ticket = await small.enter()
  for (const status of [204, 204, 429]) {
    expect((await small.send(ticket, 'a.jpg', jpeg)).status).toBe(status)
  }
})

test('a photo cut off on its way leaves nothing behind', async () => {
  const { enter, send, paths, left } = await open()
  const cookie = await enter()
  await send(cookie, 'half.jpg', '', {
    headers: { 'content-length': String(heic.length) },
    start: (sent) => {
      sent.write(heic.subarray(0, 9000))
      setTimeout(() => sent.destroy(), 100)
    },
  })
  await expect.poll(left).toEqual([])
  expect(paths).toEqual([])
})

test('the link ends when the window closes, also in the middle of a photo', async () => {
  const { link, enter, send, close, left, paths } = await open()
  const cookie = await enter()
  const { promise: started, resolve } = Promise.withResolvers<void>()
  const sending = send(cookie, 'half.jpg', '', {
    headers: { 'content-length': String(heic.length) },
    start: (sent) => sent.write(heic.subarray(0, 9000), () => resolve()),
  })
  await started
  close()
  expect((await sending).status).toBe('ECONNRESET')
  expect((await ask(link, { headers: { cookie } })).status).toBe('ECONNREFUSED')
  await expect.poll(left).toEqual([])
  expect(paths).toEqual([])
})

test('the link ends after 15 minutes without use, and use starts the wait again', async () => {
  expect(usualLimits.idle).toBe(15 * 60_000)
  const { link, enter, send, events, origin } = await open({ idle: 1500 })
  const cookie = await enter()
  const until = Date.now() + 2200
  while (Date.now() < until) {
    expect((await send(cookie, 'a.jpg', jpeg)).status).toBe(204)
    await new Promise((done) => setTimeout(done, 200))
  }
  expect(events).toEqual(['connected'])
  const nudge = setInterval(() => void ask(`${origin}/wrong`), 200)
  onTestFinished(() => clearInterval(nudge))
  await expect.poll(() => events, { timeout: 5000 }).toEqual(['connected', 'idle'])
  expect((await ask(link, { headers: { cookie } })).status).toBe('ECONNREFUSED')
})

test('many photos at once all arrive whole', async () => {
  const { enter, send, paths } = await open()
  const cookie = await enter()
  const photos = Array.from({ length: 8 }, () => Buffer.concat([jpeg, randomBytes(200_000)]))
  await Promise.all(photos.map((photo, index) => send(cookie, `${index}.jpg`, photo)))
  expect(new Set(paths.map((path) => sum(readFileSync(path))))).toEqual(new Set(photos.map(sum)))
})
